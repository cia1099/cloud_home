import { acceptLanguage, API_BASE, ApiError, isErrorEnvelope, reportUnauthorized } from './client'

export type ArchiveFormat = 'zip' | 'tar.gz'

/** The File System Access API is not in the TypeScript DOM lib yet; only the part used here. */
interface SaveFilePicker {
  showSaveFilePicker?: (options: { suggestedName: string }) => Promise<{ createWritable: () => Promise<WritableStream<Uint8Array>> }>
}

/** A selection of files below this total goes out one file at a time; the owner's rule is 1 GB (1024^3 bytes). */
export const SEPARATE_BYTES_LIMIT = 1024 ** 3
/** More files than this become one archive: browsers ask or block after several automatic downloads. */
export const MAX_SEPARATE_FILES = 10
/** Pause between the downloads of one tap, so the browser sees separate downloads and not a burst. */
const GAP_MS = 400

export interface Pickable {
  size_bytes: number
  /** Photos are always files. */
  file_type?: 'file' | 'folder'
}

/** Files only, fewer than 1 GB in total and at most 10 of them go one by one; a folder, 1 GB or more, or 11 files become an archive. */
export function planDownload(items: readonly Pickable[]): 'files' | 'archive' {
  if (items.length > MAX_SEPARATE_FILES || items.some((item) => item.file_type === 'folder')) return 'archive'
  return items.reduce((total, item) => total + item.size_bytes, 0) < SEPARATE_BYTES_LIMIT ? 'files' : 'archive'
}

/** A file to save: its name (to list it if the browser did not start it) and its download address. */
export interface SeparateFile {
  name: string
  href: string
}

export const ownFile = (id: string, name: string): SeparateFile => ({ name, href: `${API_BASE}/files/${encodeURIComponent(id)}/download` })

/** A real navigation download, so the browser streams the file to disk. */
export function startFile(href: string): void {
  const link = document.createElement('a')
  link.href = href
  link.download = ''
  document.body.append(link)
  link.click()
  link.remove()
}

/** Single file. */
export function downloadFile(id: string): void {
  startFile(ownFile(id, '').href)
}

/** The archive endpoint takes a JSON body, which a plain form cannot send, so it is fetched. */
async function requestArchive(ids: readonly string[], format: ArchiveFormat): Promise<Response> {
  let response: Response
  try {
    response = await fetch(`${API_BASE}/files/download`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'Accept-Language': acceptLanguage() },
      body: JSON.stringify({ ids, format }),
    })
  } catch {
    throw new ApiError(0, 'NETWORK', 'network error')
  }
  if (response.ok) return response
  if (response.status === 401) reportUnauthorized()
  const payload: unknown = await response.json().catch(() => undefined)
  if (isErrorEnvelope(payload)) throw new ApiError(response.status, payload.error.code, payload.error.message)
  throw new ApiError(response.status, 'UNKNOWN', response.statusText)
}

/**
 * Downloads files and folders as one archive. Where the browser can write to a chosen file
 * (Chromium) the body is piped straight to disk; elsewhere it is collected into a Blob first.
 * Resolves once the server accepted the request; `finished` settles when the bytes are saved.
 */
async function saveArchive(ids: readonly string[], format: ArchiveFormat, name: string): Promise<{ finished: Promise<void> }> {
  const filename = `${name}.${format}`
  const { showSaveFilePicker } = window as unknown as SaveFilePicker
  if (!showSaveFilePicker) {
    const blob = await requestArchive(ids, format).then((r) => r.blob())
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    link.click()
    URL.revokeObjectURL(url)
    return { finished: Promise.resolve() }
  }
  // The picker needs the click's user activation, so it opens before the request.
  const handle = await showSaveFilePicker.call(window, { suggestedName: filename })
  const writable = await handle.createWritable()
  let response: Response
  try {
    response = await requestArchive(ids, format)
  } catch (cause) {
    await writable.abort().catch(() => undefined)
    throw cause
  }
  return { finished: (response.body as ReadableStream<Uint8Array>).pipeTo(writable) }
}

let running = 0
const watchers = new Set<() => void>()
const changed = () => watchers.forEach((notify) => notify())

/** Archive downloads in progress in this tab; a pending app update waits for them (R-027). */
export const downloadsRunning = (): number => running

export function subscribeDownloads(notify: () => void): () => void {
  watchers.add(notify)
  return () => {
    watchers.delete(notify)
  }
}

/**
 * Starts the files one after the other with a short pause (what phones and Chromium tolerate best). A browser may still
 * block some of them without telling the page, so the caller lists them for the person to start by hand. Counted as a
 * download in progress while it runs.
 */
export async function downloadSeparately(files: readonly SeparateFile[], started?: (file: SeparateFile) => void): Promise<void> {
  running += 1
  changed()
  try {
    for (const [index, file] of files.entries()) {
      if (index > 0) await new Promise((resolve) => window.setTimeout(resolve, GAP_MS))
      startFile(file.href)
      started?.(file)
    }
  } finally {
    running -= 1
    changed()
  }
}

/** Counts the download from the moment it is requested until the last byte is saved (or it fails). */
export async function downloadArchive(ids: readonly string[], format: ArchiveFormat, name: string): Promise<{ finished: Promise<void> }> {
  running += 1
  changed()
  const end = () => {
    running -= 1
    changed()
  }
  try {
    const result = await saveArchive(ids, format, name)
    void result.finished.then(end, end)
    return result
  } catch (cause) {
    end()
    throw cause
  }
}
