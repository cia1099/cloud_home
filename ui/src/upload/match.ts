import type { FileItem } from '../api/files'

/** Names are compared trimmed and composed (macOS hands out a decomposed "é"), case-sensitive like the box. */
export const sameName = (name: string) => name.normalize('NFC').trim()

/** `stem` and extension as the box splits them when it numbers a name (`budget(1).xlsx`); a folder has no extension. */
function split(name: string, folder: boolean): [string, string] {
  const dot = folder ? -1 : name.lastIndexOf('.')
  return dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, '']
}

/** `n` when `candidate` is `name` numbered by the box (`stem(n)ext`), else null. */
function numberOf(candidate: string, name: string, folder: boolean): number | null {
  const [stem, ext] = split(name, folder)
  if (!candidate.startsWith(`${stem}(`) || !candidate.endsWith(`)${ext}`)) return null
  const digits = candidate.slice(stem.length + 1, candidate.length - ext.length - 1)
  return /^[1-9]\d*$/.test(digits) ? Number(digits) : null
}

/** The names of one folder of the box, and its numbered ones in order, for one name. */
function siblings(items: readonly FileItem[], name: string, folder: boolean): FileItem[] {
  return items
    .map((item) => ({ item, n: numberOf(sameName(item.name), name, folder) }))
    .filter((found): found is { item: FileItem; n: number } => found.n !== null)
    .sort((a, b) => a.n - b.n)
    .map((found) => found.item)
}

/**
 * The folder of the box that a dropped folder goes into, or null to create one. When the name belongs to a file, the box
 * has numbered the folder made last time: it is found again, unless the drop itself has a folder of that numbered name.
 */
export function matchFolder(listing: readonly FileItem[], name: string, dropped: ReadonlySet<string>): FileItem | null {
  const wanted = sameName(name)
  const folders = listing.filter((item) => item.file_type === 'folder')
  const exact = folders.find((item) => sameName(item.name) === wanted)
  if (exact) return exact
  if (!listing.some((item) => sameName(item.name) === wanted)) return null
  return siblings(folders, wanted, true).find((item) => !dropped.has(sameName(item.name))) ?? null
}

/**
 * Which of `files` (name and size) are already in this folder of the box: the same name and size, or, when the name is
 * taken, a numbered sibling of the same size whose name the drop does not carry itself (`dropped`). Each file of the box
 * answers for one dropped file only (`claimed` collects their ids). Returns the box's file per dropped one, or null.
 */
export function matchFiles(
  listing: readonly FileItem[],
  files: readonly { name: string; size: number }[],
  dropped: ReadonlySet<string>,
  claimed: Set<string>,
): (FileItem | null)[] {
  const onBox = listing.filter((item) => item.file_type === 'file')
  const byName = new Map<string, FileItem[]>()
  for (const item of onBox) byName.set(sameName(item.name), [...(byName.get(sameName(item.name)) ?? []), item])
  const taken = new Set(listing.map((item) => sameName(item.name)))
  const found: (FileItem | null)[] = files.map(() => null)
  const claim = (index: number, item: FileItem | undefined) => {
    if (!item) return
    claimed.add(item.id)
    found[index] = item
  }
  const free = (size: number) => (item: FileItem) => item.size_bytes === size && !claimed.has(item.id)
  // Exact names first, so that a numbered sibling is never taken away from the file that carries its name.
  files.forEach((file, i) => claim(i, byName.get(sameName(file.name))?.find(free(file.size))))
  files.forEach((file, i) => {
    const name = sameName(file.name)
    if (found[i] || !taken.has(name)) return
    claim(i, siblings(onBox, name, false).filter((item) => !dropped.has(sameName(item.name))).find(free(file.size)))
  })
  return found
}
