import type { FileItem } from '../api/files'
import { PHOTOS_FOLDER } from '../photos/upload'
import { each } from './each'
import { matchFolder } from './match'

const LISTINGS_AT_ONCE = 4

/** Everything anywhere below `Photos/`: its files, and the ids of its folders by path (`Photos/2019/03`). */
export async function scanPhotos(list: (parentId: string | null) => Promise<FileItem[]>): Promise<{ folders: Map<string, string>; files: FileItem[] }> {
  const folders = new Map<string, string>()
  const files: FileItem[] = []
  const root = matchFolder(await list(null), PHOTOS_FOLDER, new Set())
  let level = root ? [{ id: root.id, path: PHOTOS_FOLDER }] : []
  while (level.length > 0) {
    const next: typeof level = []
    await each(level, LISTINGS_AT_ONCE, async ({ id, path }) => {
      folders.set(path, id)
      for (const item of await list(id)) {
        if (item.file_type === 'folder') next.push({ id: item.id, path: `${path}/${item.name}` })
        else files.push(item)
      }
    })
    level = next
  }
  return { folders, files }
}
