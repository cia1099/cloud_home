import { getFile, listFolder, rawUrl, type FileItem } from '../../api/files'

/** The path segments of a relative link, or null when it points elsewhere (absolute, another site, empty, or only an anchor). */
export function relativeSegments(src: string): string[] | null {
  if (/^([a-z][a-z0-9+.-]*:|\/|#|\?)/i.test(src)) return null
  const path = src.split(/[?#]/, 1)[0]
  let decoded: string
  try {
    decoded = decodeURIComponent(path)
  } catch {
    return null
  }
  const segments = decoded.split('/').filter((s) => s !== '' && s !== '.')
  return segments.length > 0 ? segments : null
}

export interface FolderIo {
  /** The entry called `name` in the folder (null = the drive root), if any. */
  child: (folder: string | null, name: string) => Promise<FileItem | null>
  /** The parent folder id of a folder (null = the drive root). */
  parent: (folder: string) => Promise<string | null>
}

/** Walks `segments` from `start` (a folder id, null = root) and returns the file they name, or null when something is missing. */
export async function walk(io: FolderIo, start: string | null, segments: readonly string[]): Promise<FileItem | null> {
  let folder = start
  for (const [index, segment] of segments.entries()) {
    const last = index === segments.length - 1
    if (segment === '..') {
      if (folder === null || last) return null
      folder = await io.parent(folder)
      continue
    }
    const entry = await io.child(folder, segment)
    if (!entry) return null
    if (last) return entry.file_type === 'file' ? entry : null
    if (entry.file_type !== 'folder') return null
    folder = entry.id
  }
  return null
}

function folderIo(): FolderIo {
  const listings = new Map<string | null, Promise<FileItem[]>>()
  return {
    child: async (folder, name) => {
      let listing = listings.get(folder)
      if (!listing) {
        listing = listFolder(folder)
        listings.set(folder, listing)
      }
      return (await listing).find((item) => item.name === name) ?? null
    },
    parent: async (folder) => (await getFile(folder)).parent_id,
  }
}

/** Turns a relative image path in a document that lives in `folder` into the URL of the file it names, or null. */
export function folderResolver(folder: string | null): (src: string) => Promise<string | null> {
  const io = folderIo()
  return async (src) => {
    const segments = relativeSegments(src)
    const found = segments && (await walk(io, folder, segments))
    return found ? rawUrl(found.id) : null
  }
}
