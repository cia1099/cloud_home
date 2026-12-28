import { acceptLanguage, API_BASE, ApiError, isErrorEnvelope, reportUnauthorized } from './client'

export type ArchiveFormat = 'zip' | 'tar.gz'

/** The download address of a shared folder, asking for this kind of archive. */
export const inFormat = (href: string, format: ArchiveFormat) => `${href}?format=${format}`

/** The File System Access API is not in the TypeScript DOM lib yet; only the part used here. */
interface SaveFilePicker {
  showSaveFilePicker?: (options: { suggestedName: string }) => Promise<{ createWritable: () => Promise<WritableStream<Uint8Array>> }>
}

const MB = 1000 ** 2
const GB = 1000 ** 3
/** What the Settings row offers; a selection of files up to the chosen size goes out as separate files. */
export const DOWNLOAD_LIMIT_STEPS: readonly number[] = [250 * MB, 500 * MB, GB, 2 * GB, 5 * GB]
export const DEFAULT_DOWNLOAD_LIMIT = GB
/** Per device, like the view and sort preferences (the owner may later want it per account). */
export const DOWNLOAD_LIMIT_KEY = 'download.limit'
/** Pause between the downloads of one tap, so the browser sees separate downloads and not a burst. */
const GAP_MS = 400

export function parseDownloadLimit(raw: string): number | undefined {
  const value = Number(raw)
  return DOWNLOAD_LIMIT_STEPS.includes(value) ? value : undefined
}

export function readDownloadLimit(): number {
  try {
    const raw = localStorage.getItem(DOWNLOAD_LIMIT_KEY)
    return (raw === null ? undefined : parseDownloadLimit(raw)) ?? DEFAULT_DOWNLOAD_LIMIT
  } catch {
    return DEFAULT_DOWNLOAD_LIMIT // Storage blocked.
  }
}

export interface Pickable {
  size_bytes: number
  /** Photos are always files. */
  file_type?: 'file' | 'folder'
}

/** An archive only for a folder in the selection or a total above the limit from Settings (the limit itself still goes one by one); the number of files never matters. */
export function planDownload(items: readonly Pickable[], limit: number = readDownloadLimit()): 'files' | 'archive' {
  if (items.some((item) => item.file_type === 'folder')) return 'archive'
  return items.reduce((total, item) => total + item.size_bytes, 0) > limit ? 'archive' : 'files'
}

/** A file to save: its name (to list it if the browser did not start it) and its download address. */
export interface SeparateFile {
  name: string
  href: string
  /** Decides whether a phone may hand the file to the share sheet (images and videos only). */
  mime?: string | null
  /** Bytes, when the list knows them: the progress shown while saving. */
  size?: number
}

export const ownFile = (id: string, name: string, mime: string | null, size?: number): SeparateFile => ({ name, href: `${API_BASE}/files/${encodeURIComponent(id)}/download`, mime, size })

/** A real navigation download, so the browser streams the file to disk. */
export function startFile(href: string): void {
  const link = document.createElement('a')
  link.href = href
  link.download = ''
  document.body.append(link)
  link.click()
  link.remove()
}

/**
 * Asks whether a download would be accepted: a `HEAD` runs every check of the server and starts nothing.
 * A refused one must be found here, or the browser would save the error answer as the file.
 */
export async function checkDownload(href: string): Promise<void> {
  let response: Response
  try {
    response = await fetch(href, { method: 'HEAD', credentials: 'same-origin', cache: 'no-store' })
  } catch {
    throw new ApiError(0, 'NETWORK', 'network error')
  }
  if (response.ok) return
  if (response.status === 401) reportUnauthorized()
  // A `HEAD` answer has no body: the status is all there is to go by.
  const code = response.status === 429 ? 'ARCHIVE_BUSY' : response.status === 503 ? 'DRIVE_UNAVAILABLE' : 'UNKNOWN'
  throw new ApiError(response.status, code, response.statusText)
}

/** Single file. */
export function downloadFile(id: string): void {
  startFile(ownFile(id, '', null).href)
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
  return ensureOk(response)
}

/** The response when it succeeded, else the API error it carries. */
export async function ensureOk(response: Response): Promise<Response> {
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

/** Counts `work` as a download in progress while it runs. */
export async function counted<T>(work: () => Promise<T>): Promise<T> {
  running += 1
  changed()
  try {
    return await work()
  } finally {
    running -= 1
    changed()
  }
}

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
export function downloadSeparately(files: readonly SeparateFile[]): Promise<void> {
  return counted(async () => {
    for (const [index, file] of files.entries()) {
      if (index > 0) await new Promise((resolve) => window.setTimeout(resolve, GAP_MS))
      startFile(file.href)
    }
  })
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
