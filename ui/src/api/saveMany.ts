import { counted, ensureOk, type SeparateFile } from './download'

/** How several files are saved: the share sheet (phones, images and videos), a chosen folder (Chrome, Edge), else one by one. */
export type SavePlan = 'share' | 'folder' | 'separate'

/** The File System Access API is not in the TypeScript DOM lib yet; only the part used here. */
interface DirectoryHandle {
  getFileHandle: (name: string, options?: { create: boolean }) => Promise<{ createWritable: () => Promise<WritableStream<Uint8Array>> }>
}
interface DirectoryPicker {
  showDirectoryPicker?: (options: { mode: 'readwrite' }) => Promise<DirectoryHandle>
}

/**
 * "Phone" means the primary pointer is a finger (`pointer: coarse`: phones and tablets, not a laptop with a touch
 * screen and a trackpad). The layout breakpoint is not used: a narrow desktop window is still a desktop browser.
 */
export const isPhone = (): boolean => window.matchMedia('(pointer: coarse)').matches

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

/** The share sheet needs real `File` objects, so these are held in memory (a phone selection of photos and videos). */
export function fetchFiles(files: readonly SeparateFile[], signal?: AbortSignal): Promise<File[]> {
  return counted(() =>
    Promise.all(
      files.map(async (file) => {
        const response = await ensureOk(await fetch(file.href, { credentials: 'same-origin', signal }))
        const blob = await response.blob()
        return new File([blob], file.name, { type: blob.type || file.mime || '' })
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

export type FolderState = 'waiting' | 'saving' | 'done' | 'failed'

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

/** Streams the files one after the other into the folder, never into memory; one failing file does not stop the rest. */
export function saveToFolder(directory: DirectoryHandle, files: readonly SeparateFile[], onState: (file: SeparateFile, state: FolderState) => void): Promise<void> {
  return counted(async () => {
    for (const file of files) {
      onState(file, 'saving')
      let writable: WritableStream<Uint8Array> | null = null
      try {
        const handle = await directory.getFileHandle(await freeName(directory, file.name), { create: true })
        writable = await handle.createWritable()
        const response = await ensureOk(await fetch(file.href, { credentials: 'same-origin' }))
        await (response.body as ReadableStream<Uint8Array>).pipeTo(writable)
        onState(file, 'done')
      } catch {
        await writable?.abort().catch(() => undefined)
        onState(file, 'failed')
      }
    }
  })
}
