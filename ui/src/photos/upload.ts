import { getPhotosSettings } from '../api/collections'
import { createFolder, listFolder } from '../api/files'
import { isImageMime } from '../files/model'
import type { Picked } from '../upload/collect'

export const PHOTOS_FOLDER = 'Photos'

/** Photos mode takes pictures only: the images of a pick or drop, and how many other files were left out. */
export function onlyImages(picked: readonly Picked[]): { images: Picked[]; skipped: number } {
  const images = picked.filter((p) => isImageMime(p.file.type))
  return { images, skipped: picked.length - images.length }
}

/** `YYYY/MM` of a file's modified time (UTC, like the photo dates of the server). */
export function monthPath(modified: number): string {
  const date = new Date(modified)
  return `${date.getUTCFullYear()}/${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

/** Splits images by the `YYYY/MM` folder they belong in; keeps the order of first appearance. */
export function groupByMonth(images: readonly Picked[]): Map<string, Picked[]> {
  const groups = new Map<string, Picked[]>()
  for (const image of images) {
    const key = monthPath(image.file.lastModified)
    groups.set(key, [...(groups.get(key) ?? []), image])
  }
  return groups
}

export interface Destination {
  id: string
  /** For the upload panel, for example `Photos/2026/11`. */
  name: string
  images: Picked[]
}

async function childFolder(parentId: string | null, name: string): Promise<string> {
  const existing = (await listFolder(parentId)).find((item) => item.file_type === 'folder' && item.name === name)
  return existing ? existing.id : (await createFolder(name, parentId)).id
}

/**
 * Where uploads from Photos go (design/collections-spec.md section 10): the `Photos` folder at the drive
 * root, created the first time, and with the setting on a `YYYY/MM` subfolder per month of the files.
 */
export async function photosDestinations(images: readonly Picked[]): Promise<Destination[]> {
  const settings = await getPhotosSettings()
  const root = settings.folder_id ?? (await createFolder(PHOTOS_FOLDER, null)).id
  if (!settings.organize_by_month) return [{ id: root, name: PHOTOS_FOLDER, images: [...images] }]
  const years = new Map<string, string>()
  const destinations: Destination[] = []
  for (const [path, group] of groupByMonth(images)) {
    const [year, month] = path.split('/')
    let yearId = years.get(year)
    if (!yearId) {
      yearId = await childFolder(root, year)
      years.set(year, yearId)
    }
    destinations.push({ id: await childFolder(yearId, month), name: `${PHOTOS_FOLDER}/${path}`, images: group })
  }
  return destinations
}
