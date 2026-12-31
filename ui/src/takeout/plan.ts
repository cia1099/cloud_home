import type { Album } from '../api/collections'
import type { FileItem } from '../api/files'
import { monthPath, PHOTOS_FOLDER } from '../photos/upload'
import { matchFiles, sameName } from '../upload/match'
import type { ImportPlan } from '../upload/store'
import type { Library } from './library'

/** The numbers of the start sheet, and what is queued on Import. */
interface Planned extends ImportPlan {
  photos: number
  videos: number
  albums: number
  /** Albums whose name a manual album of the box has already. */
  albumsExisting: number
  favorites: number
  there: number
  bytes: number
}

/** `monthly` = the Photos month setting; `onBox` = every file anywhere below `Photos/`. */
export async function planImport(library: Library, { monthly, onBox, albums, limit }: { monthly: boolean; onBox: readonly FileItem[]; albums: readonly Album[]; limit: number }): Promise<Planned> {
  const { items } = library
  // The numbers of a sheet: name and size are taken at their word here, the queue compares the content when it matters.
  const named = items.map((item) => ({ name: item.file.name, size: item.file.size }))
  const matches = await matchFiles(onBox, named, new Set(items.map((item) => sameName(item.file.name))), new Set(), async () => true)
  const pictures = items.filter((item) => !item.video)
  const names = new Set(pictures.flatMap((item) => item.albums.map(sameName)))
  const manual = new Set(albums.filter((album) => album.kind === 'album').map((album) => sameName(album.name)))
  return {
    files: items.map(({ file, dirs, video, taken, place, albums, favorite, data }) => ({
      file,
      dirs: monthly ? [PHOTOS_FOLDER, ...monthPath(taken ?? file.lastModified).split('/')] : [PHOTOS_FOLDER],
      given: { path: dirs.length > 0 ? `${dirs[dirs.length - 1]}/${file.name}` : file.name, video, taken, place, albums, favorite, data },
    })),
    report: { other: library.other, trashed: library.trashed, descriptions: library.descriptions },
    photos: pictures.length,
    videos: items.length - pictures.length,
    albums: names.size,
    albumsExisting: [...names].filter((name) => manual.has(name)).length,
    favorites: pictures.filter((item) => item.favorite).length,
    there: matches.filter(Boolean).length,
    bytes: items.reduce((sum, item, i) => sum + (matches[i] || item.file.size > limit ? 0 : item.file.size), 0),
  }
}
