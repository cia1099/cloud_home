import { accountHeader } from './client'
import { counted, ensureOk, type SeparateFile } from './download'

/** How several files are saved: the share sheet (phones, images and videos), a chosen folder (Chrome, Edge), else one by one. */
export type SavePlan = 'share' | 'folder' | 'separate'

/** The File System Access API is not in the TypeScript DOM lib yet; only the part used here. */
interface FileHandle {
  createWritable: () => Promise<WritableStream<Uint8Array>>
  /** Chromium: renames the file in its folder. */
  move?: (name: string) => Promise<void>
}
export interface DirectoryHandle {
  name: string
  getFileHandle: (name: string, options?: { create: boolean }) => Promise<FileHandle>
  removeEntry: (name: string) => Promise<void>
}
interface DirectoryPicker {
  showDirectoryPicker?: (options: { mode: 'readwrite' }) => Promise<DirectoryHandle>
}

/**
 * "Phone" means the primary pointer is a finger (`pointer: coarse`: phones and tablets, not a laptop with a touch
 * screen and a trackpad). The layout breakpoint is not used: a narrow desktop window is still a desktop browser.
 */
const isPhone = (): boolean => window.matchMedia('(pointer: coarse)').matches

const isMedia = (file: SeparateFile): boolean => /^(image|video)\//.test(file.mime ?? '')

/** The share sheet can take these files: asked with empty stand-ins of the right type, so nothing is fetched to find out. */
function canShareAll(files: readonly SeparateFile[]): boolean {
  if (!files.every(isMedia) || typeof navigator.canShare !== 'function' || typeof navigator.share !== 'function') return false
  return navigator.canShare({ files: files.map((file) => new File([], file.name, { type: file.mime ?? '' })) })
}

export function planSave(files: readonly SeparateFile[]): SavePlan {
  if (isPhone()) return canShareAll(files) ? 'share' : 'separate'
  return typeof (window as unknown as DirectoryPicker).showDirectoryPicker === 'function' ? 'folder' : 'separate'
}

export interface PrepareProgress {
  /** Files fully fetched. */
  items: number
  loaded: number
  /** Sum of the known sizes, 0 when any file's size is unknown. */
  total: number
}

/** The share sheet needs real `File` objects, so these are held in memory (a phone selection of photos and videos). */
export function fetchFiles(files: readonly SeparateFile[], signal?: AbortSignal, onProgress?: (progress: PrepareProgress) => void): Promise<File[]> {
  const total = files.every((file) => file.size !== undefined) ? files.reduce((sum, file) => sum + (file.size ?? 0), 0) : 0
  const progress: PrepareProgress = { items: 0, loaded: 0, total }
  return counted(() =>
    Promise.all(
      files.map(async (file) => {
        const response = await ensureOk(await fetch(file.href, { credentials: 'same-origin', headers: accountHeader(), signal }))
        const chunks: Uint8Array<ArrayBuffer>[] = []
        const reader = (response.body as ReadableStream<Uint8Array<ArrayBuffer>>).getReader()
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          chunks.push(value)
          progress.loaded += value.length
          onProgress?.({ ...progress })
        }
        progress.items += 1
        onProgress?.({ ...progress })
        const type = response.headers.get('Content-Type') ?? file.mime ?? ''
        return new File(chunks, file.name, { type })
      }),
    ),
  )
}

export type ShareResult = 'shared' | 'cancelled' | 'needs-tap'

/**
 * Opens the share sheet. The browser only allows it shortly after a tap and the fetch can use that time up
 * (`NotAllowedError`): the caller then shows a Share button and calls this again from that tap. Closing the sheet
 * (`AbortError`) is the person's choice, not an error.
 */
export async function shareFiles(files: File[]): Promise<ShareResult> {
  try {
    await navigator.share({ files })
    return 'shared'
  } catch (cause) {
    const name = cause instanceof DOMException ? cause.name : ''
    if (name === 'AbortError') return 'cancelled'
    if (name === 'NotAllowedError') return 'needs-tap'
    throw cause
  }
}

type FolderState = 'waiting' | 'saving' | 'done' | 'failed'
/** The fetch broke off, or the folder refused the bytes. */
export type FailReason = 'conn' | 'disk'

export interface FileProgress {
  state: FolderState
  /** Bytes written so far. */
  loaded: number
  reason?: FailReason
}

/** `name (1).ext`, `name (2).ext`, ... until the folder has no file of that name. */
async function freeName(directory: DirectoryHandle, name: string): Promise<string> {
  const dot = name.lastIndexOf('.')
  const [stem, extension] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, '']
  for (let attempt = 0; ; attempt += 1) {
    const candidate = attempt === 0 ? name : `${stem} (${attempt})${extension}`
    try {
      await directory.getFileHandle(candidate)
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'NotFoundError') return candidate
      throw cause
    }
  }
}

/** Asks for a folder; null when the person closes the picker. Must be called from the tap. */
export async function pickFolder(): Promise<DirectoryHandle | null> {
  try {
    return await (window as unknown as Required<DirectoryPicker>).showDirectoryPicker({ mode: 'readwrite' })
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') return null
    throw cause
  }
}

/** A write the folder refused is a `DOMException`; a broken download is a `TypeError` or an API error. */
const reasonOf = (cause: unknown): FailReason => (cause instanceof DOMException ? 'disk' : 'conn')

/**
 * Streams one file into the folder. Where the browser can rename (`move`) it is written under a temporary name and
 * renamed when complete; otherwise it is written under its final name. Either way a failed or cancelled save removes
 * what was written, so the folder never keeps a half file (B-9).
 */
async function saveOne(directory: DirectoryHandle, file: SeparateFile, signal: AbortSignal, onBytes: (loaded: number) => void): Promise<void> {
  const final = await freeName(directory, file.name)
  let written = final
  let writable: WritableStream<Uint8Array> | null = null
  try {
    written = `${final}.part`
    let handle = await directory.getFileHandle(written, { create: true })
    const rename = typeof handle.move === 'function'
    if (!rename) {
      // No rename in this browser: write under the final name from the start.
      await directory.removeEntry(written)
      written = final
      handle = await directory.getFileHandle(final, { create: true })
    }
    writable = await handle.createWritable()
    const response = await ensureOk(await fetch(file.href, { credentials: 'same-origin', headers: accountHeader(), signal }))
    let loaded = 0
    const count = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        loaded += chunk.length
        onBytes(loaded)
        controller.enqueue(chunk)
      },
    })
    await (response.body as ReadableStream<Uint8Array>).pipeThrough(count).pipeTo(writable)
    if (rename) await handle.move?.(final)
  } catch (cause) {
    await writable?.abort().catch(() => undefined)
    await directory.removeEntry(written).catch(() => undefined)
    throw cause
  }
}

/**
 * Streams the files one after the other into the folder, never into memory; one failing file does not stop the rest.
 * Aborting stops the current file (its partial file is removed) and the rest are left as they were.
 */
export function saveToFolder(directory: DirectoryHandle, files: readonly SeparateFile[], onProgress: (file: SeparateFile, progress: FileProgress) => void, signal: AbortSignal): Promise<void> {
  return counted(async () => {
    for (const file of files) {
      if (signal.aborted) return
      onProgress(file, { state: 'saving', loaded: 0 })
      try {
        await saveOne(directory, file, signal, (loaded) => onProgress(file, { state: 'saving', loaded }))
        onProgress(file, { state: 'done', loaded: file.size ?? 0 })
      } catch (cause) {
        if (signal.aborted) return
        onProgress(file, { state: 'failed', loaded: 0, reason: reasonOf(cause) })
      }
    }
  })
}
