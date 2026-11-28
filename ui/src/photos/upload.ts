import { createFolder, listFolder } from '../api/files'
import { isImageMime } from '../files/model'
import type { Picked } from '../upload/model'

export const PHOTOS_FOLDER = 'Photos'

/** The `Photos` folder at the drive root, created when it is not there yet. */
export async function photosFolderId(): Promise<string> {
  const root = await listFolder(null)
  const existing = root.find((item) => item.file_type === 'folder' && item.name === PHOTOS_FOLDER)
  return existing ? existing.id : (await createFolder(PHOTOS_FOLDER, null)).id
}

/** Photos mode takes pictures only: the images of a pick or drop, and how many other files were left out. */
export function onlyImages(picked: readonly Picked[]): { images: Picked[]; skipped: number } {
  const images = picked.filter((p) => isImageMime(p.file.type))
  return { images, skipped: picked.length - images.length }
}
