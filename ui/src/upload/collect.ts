/** A file picked or dropped, with the folders above it relative to the dropped top-level folder (empty for a loose file). */
export interface Picked {
  file: File
  dirs: string[]
}

/** What a drop or pick holds. `folders` lists every folder, also the empty ones (a drop only; the picker has no such thing). */
export interface Collected {
  files: Picked[]
  folders: string[][]
}

/** Files the computer writes by itself: inside a folder they would add another numbered copy on every run. */
const SYSTEM_FILES: ReadonlySet<string> = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini', 'Icon\r'])
const SYSTEM_FOLDERS: ReadonlySet<string> = new Set(['.tmp.drivedownload', '.tmp.driveupload'])

const isSystem = (dirs: readonly string[], name: string) => dirs.length > 0 && (SYSTEM_FILES.has(name) || dirs.some((dir) => SYSTEM_FOLDERS.has(dir)))

/** Files from an `<input type=file>`. With `webkitdirectory` each file carries its path ("Photos/2024/a.jpg"). */
export function fromInput(list: FileList | null): Collected {
  const files = [...(list ?? [])].map((file) => ({ file, dirs: directoriesOf(file.webkitRelativePath) })).filter(({ file, dirs }) => !isSystem(dirs, file.name))
  const folders = new Map<string, string[]>()
  for (const { dirs } of files) for (let depth = 1; depth <= dirs.length; depth++) folders.set(dirs.slice(0, depth).join('/'), dirs.slice(0, depth))
  return { files, folders: [...folders.values()] }
}

/** "Photos/2024/a.jpg" → ["Photos", "2024"]; a plain file name has no directories. */
export function directoriesOf(relativePath: string): string[] {
  return relativePath.split('/').filter(Boolean).slice(0, -1)
}

export interface Dropped {
  entry: FileSystemEntry | null
  file: File | null
}

/** The name shown while a drop is read; null when several things were dropped. */
export const droppedName = (dropped: readonly Dropped[]): string | null => (dropped.length === 1 ? (dropped[0].entry?.name ?? dropped[0].file?.name ?? null) : null)

/** The entries of a drop. They must be taken synchronously inside the drop event (the list is cleared afterwards). */
export function takeDropped(items: DataTransferItemList): Dropped[] {
  return [...items].filter((item) => item.kind === 'file').map((item) => ({ entry: item.webkitGetAsEntry(), file: item.getAsFile() }))
}

const readBatch = (reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> => new Promise((resolve, reject) => reader.readEntries(resolve, reject))
const toFile = (entry: FileSystemFileEntry): Promise<File> => new Promise((resolve, reject) => entry.file(resolve, reject))

/**
 * Reads everything under the dropped entries. `onFound` hears the number of files so far; aborting `signal` ends the
 * reading with an `AbortError`.
 */
export async function readDropped(dropped: readonly Dropped[], signal: AbortSignal, onFound: (count: number) => void = () => undefined): Promise<Collected> {
  const out: Collected = { files: [], folders: [] }
  const add = (file: File, dirs: string[]) => {
    if (isSystem(dirs, file.name)) return
    out.files.push({ file, dirs })
    onFound(out.files.length)
  }
  const walk = async (entry: FileSystemEntry, dirs: string[]): Promise<void> => {
    signal.throwIfAborted()
    if (entry.isFile) {
      // A system file is skipped unopened: it may not even be readable.
      if (!isSystem(dirs, entry.name)) add(await toFile(entry as FileSystemFileEntry), dirs)
    } else if (entry.isDirectory && !SYSTEM_FOLDERS.has(entry.name)) {
      const inside = [...dirs, entry.name]
      out.folders.push(inside)
      const reader = (entry as FileSystemDirectoryEntry).createReader()
      // readEntries returns the directory in batches; an empty batch means the end.
      for (let batch = await readBatch(reader); batch.length > 0; batch = await readBatch(reader)) {
        for (const child of batch) await walk(child, inside)
      }
    }
  }
  for (const { entry, file } of dropped) {
    if (entry) await walk(entry, [])
    else if (file) add(file, []) // no entry API: plain files only
  }
  return out
}
