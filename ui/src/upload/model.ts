import type { MessageKey } from '../i18n/messages/en'
import { sameName } from './match'

/** Concurrent transfers: few enough that each large file gets the full link (design/app-spec.md section 4). */
export const MAX_CONCURRENT = 2

/**
 * `check`: to be compared with the box before anything is sent (also a file whose transfer was interrupted). `there` and
 * `large` are never sent. Every file ends as exactly one of `done`, `there`, `failed`, `cancelled` or `large`.
 */
type FileState = 'check' | 'wait' | 'send' | 'done' | 'there' | 'failed' | 'cancelled' | 'large'

export interface UploadFile {
  /** Only a reference: the browser streams the bytes from disk while sending. */
  file: File
  dirs: string[]
  state: FileState
  loaded: number
  error: MessageKey | null
  /** The name the box stored the file under (it may differ from the file's own). */
  savedAs: string | null
  /** The box's file that answers for it, once uploaded or found there. */
  box: { id: string; image: boolean } | null
  /** Set for the files of a Google Photos import. */
  given?: Given
}

/** What a Google Photos export says about one of its files. */
export interface Given {
  /** Where the file lies in the export, for the lists of the summary. */
  path: string
  video: boolean
  /** The wall clock the photo was taken at, written as UTC (ms). */
  taken: number | null
  place: { latitude: number; longitude: number } | null
  albums: string[]
  favorite: boolean
  /** Google's data file was found for it. */
  data: boolean
}

/** What the summary says about files the import does not send, from reading the export. */
export interface Report {
  other: string[]
  trashed: number
  descriptions: number
}

/** The steps of an import after its files: albums and favorites are written at the end, then they are `done`. */
interface ImportState {
  phase: 'files' | 'albums' | 'done'
  report: Report
  albums: { added: number; existing: number }
  /** Photos of the export that are now marked. */
  favorites: number
  /** A null name is the favorites. */
  failed: { name: string | null; error: MessageKey }[]
}

/** A folder of the drop. `there` = it was on the box already, `made` = created by this run. */
export interface UploadDir {
  path: string[]
  state: 'check' | 'wait' | 'send' | 'made' | 'there' | 'failed' | 'cancelled'
  error: MessageKey | null
}

export interface Destination {
  /** Null = the root. */
  id: string | null
  name: string
}

/** One row of the panel: a dropped folder, a loose file, or a Google Photos import. */
export interface Job {
  id: string
  kind: 'folder' | 'file' | 'import'
  /** The dropped folder's or the file's own name. */
  name: string
  dest: Destination
  files: UploadFile[]
  dirs: UploadDir[]
  /** A check of its `check` entries is running. */
  checking: boolean
  /** False until the first check is through: a folder has no row before that. */
  checked: boolean
  /** The top folder existed on the box: its content is merged. */
  merge: boolean
  /** The name of the top folder on the box, when it is not the dropped name. */
  savedAs: string | null
  stopped: boolean
  /** The upload limit of the last check, in bytes. */
  limit: number
  /** Ids of the box's files that answer for a file of this job. */
  claimed: Set<string>
  gp?: ImportState
}

export type PauseReason = 'offline' | 'box' | 'drive' | 'full'

export interface Counts {
  found: number
  uploaded: number
  there: number
  failed: number
  cancelled: number
  large: number
  renamed: number
  /** Not yet decided: to check, waiting or being sent. */
  left: number
}

/** What a row shows. */
export interface Row {
  id: string
  kind: Job['kind']
  name: string
  savedAs: string | null
  /** `finishing` = an import's files are through, its albums and favorites are being written. */
  status: 'waiting' | 'uploading' | 'finishing' | 'stopped' | 'finished'
  merge: boolean
  counts: Counts
  /** Bytes of the files that are (or were) to be sent, and how many of them are sent. */
  loaded: number
  total: number
  /** Files to send: without those already there and the too large ones. */
  toSend: number
  foldersMade: number
  /** Albums and favorites of an import that could not be written. */
  albumsFailed: number
  /** The first three too large files, by name. */
  largeNames: string[]
  limit: number
  error: MessageKey | null
  /** Something failed that another try can put right. */
  retry: boolean
}

/** A file over the limit would only be refused again. */
export const canRetry = (error: MessageKey | null) => error !== 'error.PAYLOAD_TOO_LARGE'

export const isPending = (state: FileState | UploadDir['state']) => state === 'check' || state === 'wait' || state === 'send'

/** True when the box stored the file under another name than its own (`a.txt` → `a(1).txt`). */
export const wasRenamed = (f: UploadFile) => f.savedAs !== null && sameName(f.savedAs) !== sameName(f.file.name)

export function rowOf(job: Job): Row {
  const counts: Counts = { found: job.files.length, uploaded: 0, there: 0, failed: 0, cancelled: 0, large: 0, renamed: 0, left: 0 }
  let loaded = 0
  let total = 0
  let sending = false
  let error: MessageKey | null = null
  let retry = (job.gp?.failed.length ?? 0) > 0
  const largeNames: string[] = []
  for (const f of job.files) {
    if (f.state === 'there') counts.there += 1
    else if (f.state === 'large') {
      counts.large += 1
      if (largeNames.length < 3) largeNames.push(f.file.name)
    } else {
      total += f.file.size
      if (f.state === 'done') {
        counts.uploaded += 1
        loaded += f.file.size
        if (wasRenamed(f)) counts.renamed += 1
      } else if (f.state === 'failed') {
        counts.failed += 1
        error ??= f.error
        retry ||= canRetry(f.error)
      } else if (f.state === 'cancelled') counts.cancelled += 1
      else {
        counts.left += 1
        if (f.state === 'send') {
          sending = true
          loaded += f.loaded
        }
      }
    }
  }
  let foldersMade = 0
  let dirsLeft = 0
  for (const dir of job.dirs) {
    if (dir.state === 'made') foldersMade += 1
    else if (isPending(dir.state)) dirsLeft += 1
    // A folder that could not be made and holds no file has nothing else to report it.
    else if (dir.state === 'failed' && !job.files.some((f) => dir.path.every((name, i) => f.dirs[i] === name))) {
      counts.failed += 1
      error ??= dir.error
      retry = true
    }
  }
  const finishing = job.gp !== undefined && job.gp.phase !== 'done' && !job.stopped
  const busy = job.checking || counts.left > 0 || dirsLeft > 0 || finishing
  const idle = finishing && !job.checking && counts.left === 0 ? 'finishing' : 'waiting'
  const status = busy ? (sending ? 'uploading' : idle) : job.stopped ? 'stopped' : 'finished'
  return {
    id: job.id,
    kind: job.kind,
    name: job.name,
    savedAs: job.savedAs,
    status,
    merge: job.merge,
    counts,
    loaded,
    total,
    toSend: counts.found - counts.there - counts.large,
    foldersMade,
    albumsFailed: job.gp?.failed.length ?? 0,
    largeNames,
    limit: job.limit,
    error,
    retry,
  }
}

/** Seconds left at the average speed so far; null until there is enough to estimate from. */
export function remainingSeconds(loaded: number, total: number, elapsedMs: number): number | null {
  if (loaded <= 0 || elapsedMs < 2000 || loaded >= total) return null
  return Math.ceil((total - loaded) / (loaded / (elapsedMs / 1000)))
}

/** Rounds a duration up to one readable unit (45 s, 3 min, 2 h) for `Intl.NumberFormat`. */
export function durationParts(seconds: number): { value: number; unit: 'second' | 'minute' | 'hour' } {
  if (seconds < 60) return { value: Math.max(1, Math.ceil(seconds)), unit: 'second' }
  if (seconds < 3600) return { value: Math.ceil(seconds / 60), unit: 'minute' }
  return { value: Math.ceil(seconds / 3600), unit: 'hour' }
}

/** The header of the panel: which title it has, and the number in it. */
export type Header =
  | { state: 'reading' | 'checking' | 'paused' | 'finishing' | 'stopped' | 'there' | 'done' | 'failed' | 'cancelled' }
  | { state: 'active' | 'partial'; n: number }

export function headerOf({ rows, pause, active, checking, reading }: { rows: readonly Row[]; pause: PauseReason | null; active: boolean; checking: unknown; reading: unknown }): Header | null {
  if (pause && active) return { state: 'paused' }
  const running = rows.filter(isRunning)
  if (running.length > 0 && running.every((row) => row.status === 'finishing')) return { state: 'finishing' }
  if (running.length > 0) return { state: 'active', n: running.reduce((sum, row) => sum + row.counts.left, 0) }
  if (checking) return { state: 'checking' }
  if (reading) return { state: 'reading' }
  if (rows.length === 0) return null
  if (rows.some((row) => row.status === 'stopped' && row.kind !== 'file')) return { state: 'stopped' }
  const sum = (pick: (row: Row) => number) => rows.reduce((total, row) => total + pick(row), 0)
  const missing = sum((row) => row.counts.failed + row.counts.large + row.albumsFailed)
  const uploaded = sum((row) => row.counts.uploaded)
  if (missing > 0) return uploaded === 0 && rows.every((row) => row.kind === 'file') ? { state: 'failed' } : { state: 'partial', n: missing }
  if (uploaded > 0) return { state: 'done' }
  if (sum((row) => row.counts.cancelled) > 0) return { state: 'cancelled' }
  return { state: sum((row) => row.counts.there) > 0 && sum((row) => row.foldersMade) === 0 ? 'there' : 'done' }
}

export const relativePath = (dirs: readonly string[], name: string) => [...dirs.slice(1), name].join('/')

export const isRunning = (row: Row) => row.status === 'waiting' || row.status === 'uploading' || row.status === 'finishing'

/** A file as its folder and name (an album has no folder), and what there is to say about it. */
export interface Line {
  folder: string
  name: string
  note?: string
}

export const fileLine = (path: string, note?: string): Line => {
  const slash = path.lastIndexOf('/')
  return { folder: path.slice(0, Math.max(0, slash)), name: path.slice(slash + 1), note }
}
