import { ApiError } from '../api/client'
import { errorKey } from '../api/errors'
import type { FileItem } from '../api/files'
import type { Collected } from './collect'
import { matchFiles, matchFolder, sameName } from './match'
import { isPending, MAX_CONCURRENT, relativePath, rowOf, wasRenamed, type Destination, type Job, type PauseReason, type Row, type UploadDir, type UploadFile } from './model'

/** What the queue needs from the box and the browser. */
export interface Backend {
  list: (parentId: string | null) => Promise<FileItem[]>
  createFolder: (name: string, parentId: string | null) => Promise<FileItem>
  upload: (file: File, parentId: string | null, onProgress: (loaded: number) => void, signal: AbortSignal) => Promise<FileItem>
  /** The largest file the box takes, in bytes. */
  limit: () => Promise<number>
  /** Whether the box answers, and has its drive. */
  probe: () => Promise<'ok' | 'drive' | 'gone'>
  online: () => boolean
}

export interface Snapshot {
  rows: Row[]
  /** Folders being read from a drop (shown from 300 ms on). */
  reading: { name: string | null; found: number } | null
  /** Dropped folders being compared with the box for the first time. */
  checking: { found: number } | null
  pause: PauseReason | null
  /** Work is queued or running. */
  active: boolean
  /** The folder the latest upload goes into. */
  destName: string
  /** How many drops have been read: the panel takes the focus after each. */
  drops: number
  /** Time spent sending since the queue was last idle, without pauses: `ms` so far, plus the time since `since`. */
  clock: { ms: number; since: number | null }
}

export interface Details {
  failed: { path: string; error: UploadFile['error'] }[]
  large: { path: string; size: number }[]
  renamed: { path: string; savedAs: string }[]
  limit: number
}

const PUBLISH_MS = 250
const READING_AFTER_MS = 300
const PROBE_MS = 5000
const LISTINGS_AT_ONCE = 4

const EMPTY: Snapshot = { rows: [], reading: null, checking: null, pause: null, active: false, destName: '', drops: 0, clock: { ms: 0, since: null } }

const key = (dirs: readonly string[]) => dirs.join('/')
const fileKey = (dirs: readonly string[], name: string, size: number) => `${key(dirs)}/${name}:${size}`

/** Runs `task` for every item, at most `limit` at once. */
async function each<T>(items: readonly T[], limit: number, task: (item: T) => Promise<void>): Promise<void> {
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) await task(items[next++])
    }),
  )
}

/**
 * The upload queue of the signed-in app. A dropped folder is compared with the box first: folders of the same name are
 * merged into, files already there are left out. The box being away pauses the queue; it never fails a file.
 */
export class UploadStore {
  private jobs: Job[] = []
  private readings = new Map<AbortController, { name: string | null; found: number; shown: boolean }>()
  private pause: PauseReason | null = null
  private running = new Map<UploadFile, AbortController>()
  private runningDirs = 0
  /** Ids of folders found or made, per job and relative path; a promise while one is being made. */
  private folders = new Map<Job, Map<string, Promise<string | null>>>()
  private listeners = new Set<() => void>()
  private snapshot = EMPTY
  private published = 0
  private publishTimer: ReturnType<typeof setTimeout> | undefined
  private probeTimer: ReturnType<typeof setTimeout> | undefined
  private sequence = 0
  private drops = 0
  private clock: { ms: number; since: number | null } = { ms: 0, since: null }

  private readonly backend: Backend

  constructor(backend: Backend) {
    this.backend = backend
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  readonly getSnapshot = (): Snapshot => this.snapshot

  /** Reads a drop, then queues what it holds. */
  async read(name: string | null, dest: Destination, reader: (signal: AbortSignal, onFound: (count: number) => void) => Promise<Collected>): Promise<void> {
    this.drops += 1
    const controller = new AbortController()
    const reading = { name, found: 0, shown: false }
    this.readings.set(controller, reading)
    const timer = setTimeout(() => {
      reading.shown = true
      this.publish()
    }, READING_AFTER_MS)
    try {
      const collected = await reader(controller.signal, (found) => {
        reading.found = found
        this.publishSoon()
      })
      if (!controller.signal.aborted) this.add(collected, dest)
    } catch (cause) {
      if (!controller.signal.aborted) throw cause
    } finally {
      clearTimeout(timer)
      this.readings.delete(controller)
      this.publish()
    }
  }

  add(collected: Collected, dest: Destination): void {
    const tops = new Map<string, Collected>()
    const top = (name: string) => tops.get(name) ?? tops.set(name, { files: [], folders: [] }).get(name)!
    for (const folder of collected.folders) top(folder[0]).folders.push(folder)
    for (const picked of collected.files) {
      if (picked.dirs.length > 0) top(picked.dirs[0]).files.push(picked)
      else this.jobs.push(this.newJob('file', picked.file.name, dest, [picked], []))
    }
    for (const [name, content] of tops) {
      const at = this.jobs.findIndex((job) => job.kind === 'folder' && job.name === name && job.dest.id === dest.id)
      const old = at < 0 ? undefined : this.jobs[at]
      if (old && this.busy(old)) this.join(old, content)
      else {
        // A finished or stopped row of the same folder gives way: this is a new run, and it finds what is there.
        const job = this.newJob('folder', name, dest, content.files, content.folders)
        if (old) {
          this.folders.delete(old)
          this.jobs[at] = job
        } else this.jobs.push(job)
      }
    }
    this.publish()
    this.pump()
  }

  private newJob(kind: Job['kind'], name: string, dest: Destination, files: Collected['files'], folders: string[][]): Job {
    return {
      id: `u${++this.sequence}`,
      kind,
      name,
      dest,
      files: files.map(({ file, dirs }) => ({ file, dirs, state: 'check', loaded: 0, error: null, savedAs: null })),
      dirs: folders.map((path) => ({ path, state: 'check', error: null })),
      checking: false,
      checked: false,
      merge: false,
      savedAs: null,
      stopped: false,
      limit: Infinity,
      claimed: new Set(),
    }
  }

  /** The same folder dropped again while its row is active: what is queued already is ignored, the rest joins. */
  private join(job: Job, content: Collected): void {
    const known = new Map(job.files.map((f) => [fileKey(f.dirs, f.file.name, f.file.size), f]))
    for (const { file, dirs } of content.files) {
      const old = known.get(fileKey(dirs, file.name, file.size))
      if (!old) job.files.push({ file, dirs, state: 'check', loaded: 0, error: null, savedAs: null })
      else if (old.state === 'failed' || old.state === 'cancelled') Object.assign(old, { file, state: 'check', error: null })
    }
    const paths = new Set(job.dirs.map((dir) => key(dir.path)))
    for (const path of content.folders) if (!paths.has(key(path))) job.dirs.push({ path, state: 'check', error: null })
    job.stopped = false
  }

  private busy(job: Job): boolean {
    return job.checking || job.files.some((f) => isPending(f.state)) || job.dirs.some((d) => isPending(d.state))
  }

  /** Cancels what has not been uploaded in these jobs (without `ids`, in all); a folder not yet compared has sent nothing and disappears. */
  stop(ids?: readonly string[]): void {
    for (const job of this.jobs.filter((job) => (ids?.includes(job.id) ?? true) && this.busy(job))) {
      job.stopped = true
      for (const f of job.files) {
        if (!isPending(f.state)) continue
        this.running.get(f)?.abort()
        f.state = 'cancelled'
        f.loaded = 0
      }
      for (const dir of job.dirs) if (isPending(dir.state)) dir.state = 'cancelled'
    }
    this.jobs = this.jobs.filter((job) => job.kind === 'file' || job.checked || !job.stopped)
    if (!this.jobs.some((job) => this.busy(job))) this.setPause(null)
    this.publish()
    this.pump()
  }

  /** Stops the reading of drops: nothing of them was sent. */
  stopReading(): void {
    for (const controller of this.readings.keys()) controller.abort()
    this.readings.clear()
    this.publish()
  }

  /** Continue (what was cancelled) or Retry Failed (what failed): these are compared with the box again. */
  again(id: string, which: 'failed' | 'cancelled'): void {
    const job = this.jobs.find((item) => item.id === id)
    if (!job) return
    job.stopped = false
    this.folders.delete(job)
    for (const entry of [...job.files, ...job.dirs]) {
      if (entry.state === which) Object.assign(entry, { state: 'check', error: null })
    }
    this.publish()
    this.pump()
  }

  /** Takes the rows away (the panel closes). Nothing may be running. */
  clear(): void {
    this.jobs = this.jobs.filter((job) => this.busy(job))
    for (const job of this.folders.keys()) if (!this.jobs.includes(job)) this.folders.delete(job)
    this.publish()
  }

  details(id: string): Details {
    const job = this.jobs.find((item) => item.id === id)
    const out: Details = { failed: [], large: [], renamed: [], limit: job?.limit ?? Infinity }
    for (const f of job?.files ?? []) {
      const path = relativePath(f.dirs, f.file.name)
      if (f.state === 'failed') out.failed.push({ path, error: f.error })
      else if (f.state === 'large') out.large.push({ path, size: f.file.size })
      else if (f.state === 'done' && wasRenamed(f)) out.renamed.push({ path, savedAs: f.savedAs! })
    }
    return out
  }

  /** The browser went offline or came back. */
  setOnline(online: boolean): void {
    if (online) {
      if (this.pause === null || this.pause === 'offline') this.resume()
    } else if (this.jobs.some((job) => this.busy(job))) {
      this.setPause('offline')
      for (const controller of this.running.values()) controller.abort()
      this.publish()
    }
  }

  /** "Try Again" on a full drive; also how a pause ends by itself. */
  resume(): void {
    this.setPause(null)
    this.publish()
    this.pump()
  }

  /** The session ended: whatever is under way is dropped. */
  dispose(): void {
    for (const controller of [...this.readings.keys(), ...this.running.values()]) controller.abort()
    this.jobs = []
    clearTimeout(this.publishTimer)
    this.publishTimer = undefined
    clearTimeout(this.probeTimer)
  }

  private setPause(reason: PauseReason | null): void {
    this.pause = reason
    clearTimeout(this.probeTimer)
    // Box and drive come back by themselves and are asked for; offline is told by the browser, full by the person.
    if (reason === 'box' || reason === 'drive') {
      this.probeTimer = setTimeout(async () => {
        const answer = await this.backend.probe()
        if (this.pause !== reason) return
        if (answer === 'ok') this.resume()
        else {
          this.setPause(answer === 'drive' ? 'drive' : 'box')
          this.publish()
        }
      }, PROBE_MS)
    }
  }

  /** Whether an error concerns the box as a whole: then the queue pauses. Else it belongs to the file at hand. */
  private async pausesFor(cause: unknown): Promise<boolean> {
    if (!(cause instanceof ApiError)) return false
    if (cause.code === 'DRIVE_UNAVAILABLE') this.setPause('drive')
    else if (cause.code === 'INSUFFICIENT_STORAGE') this.setPause('full')
    else if (cause.code !== 'NETWORK') return false
    else if (!this.backend.online()) this.setPause('offline')
    else if (this.pause === null) {
      const answer = await this.backend.probe()
      // Another request may have found the box away meanwhile: then this one was cut off too.
      if (answer === 'ok') return this.pause !== null
      this.setPause(answer === 'drive' ? 'drive' : 'box')
    }
    return true
  }

  /** Fills the free places. Loose files go before the waiting files of a folder, so one PDF does not wait for hours. */
  private pump(): void {
    if (this.pause !== null || !this.backend.online()) return
    for (const job of this.jobs) {
      if (!job.checking && (job.files.some((f) => f.state === 'check') || job.dirs.some((d) => d.state === 'check'))) void this.check(job)
    }
    const order = [...this.jobs.filter((job) => job.kind === 'file'), ...this.jobs.filter((job) => job.kind === 'folder')]
    for (const job of order) {
      // Nothing of a job is sent while it is being compared: a folder whose making got no answer would be made twice.
      if (job.checking) continue
      while (this.running.size + this.runningDirs < MAX_CONCURRENT) {
        const dir = job.dirs.find((d) => d.state === 'wait')
        if (dir) void this.makeDir(job, dir)
        else {
          const file = job.files.find((f) => f.state === 'wait')
          if (!file) break
          void this.send(job, file)
        }
      }
    }
    this.tick()
  }

  /** Compares the `check` entries of a job with the box. */
  private async check(job: Job): Promise<void> {
    job.checking = true
    const files = job.files.filter((f) => f.state === 'check')
    const dirs = job.dirs.filter((d) => d.state === 'check')
    try {
      const limit = await this.backend.limit().catch((cause: unknown) => {
        if (cause instanceof ApiError && (cause.code === 'NETWORK' || cause.code === 'DRIVE_UNAVAILABLE')) throw cause
        return Infinity // The box still refuses what is too large.
      })
      job.limit = limit
      const fitting = files.filter((f) => f.file.size <= limit)
      const there = job.kind === 'folder' ? await this.compare(job, fitting, dirs) : { files: new Map<UploadFile, FileItem>(), dirs: new Set<UploadDir>() }
      for (const f of files) {
        // Stopped meanwhile.
        if (f.state !== 'check') continue
        if (f.file.size > limit) {
          if (job.kind === 'folder') f.state = 'large'
          else Object.assign(f, { state: 'failed', error: 'error.PAYLOAD_TOO_LARGE' })
        } else f.state = there.files.has(f) ? 'there' : 'wait'
      }
      for (const dir of dirs) if (dir.state === 'check') dir.state = there.dirs.has(dir) ? 'there' : 'wait'
      job.checked = true
    } catch (cause) {
      if (!(await this.pausesFor(cause))) {
        for (const entry of [...files, ...dirs]) if (entry.state === 'check') Object.assign(entry, { state: 'failed', error: errorKey(cause) })
        job.checked = true
      }
    } finally {
      job.checking = false
      this.publish()
      this.pump()
    }
  }

  /** Looks for the folders of the drop on the box, level by level, and for the files in those that exist. */
  private async compare(job: Job, files: UploadFile[], dirs: UploadDir[]) {
    const ids = this.folders.get(job) ?? new Map<string, Promise<string | null>>()
    this.folders.set(job, ids)
    const droppedDirs = new Map<string, Set<string>>()
    const droppedFiles = new Map<string, Set<string>>()
    const into = (map: Map<string, Set<string>>, at: string, name: string) => (map.get(at) ?? map.set(at, new Set()).get(at)!).add(sameName(name))
    for (const dir of job.dirs) into(droppedDirs, key(dir.path.slice(0, -1)), dir.path[dir.path.length - 1])
    for (const f of job.files) into(droppedFiles, key(f.dirs), f.file.name)

    const wanted = new Map<string, string[]>()
    const want = (path: readonly string[]) => {
      for (let depth = 1; depth <= path.length; depth++) wanted.set(key(path.slice(0, depth)), path.slice(0, depth))
    }
    for (const f of files) want(f.dirs)
    for (const dir of dirs) want(dir.path)

    const listings = new Map<string, FileItem[]>([['', await this.backend.list(job.dest.id)]])
    const onBox = new Set<string>()
    for (let depth = 1; ; depth++) {
      const level = [...wanted.values()].filter((path) => path.length === depth)
      if (level.length === 0) break
      await each(level, LISTINGS_AT_ONCE, async (path) => {
        const parent = key(path.slice(0, -1))
        const found = matchFolder(listings.get(parent) ?? [], path[depth - 1], droppedDirs.get(parent) ?? new Set())
        if (!found) return
        const at = key(path)
        onBox.add(at)
        ids.set(at, Promise.resolve(found.id))
        if (depth === 1) {
          // Only what was there before this job made anything counts as merged into.
          if (!job.checked) job.merge = true
          job.savedAs = sameName(found.name) === sameName(job.name) ? null : found.name
        }
        listings.set(at, await this.backend.list(found.id))
      })
    }

    const found = new Map<UploadFile, FileItem>()
    const perDir = new Map<string, UploadFile[]>()
    for (const f of files) (perDir.get(key(f.dirs)) ?? perDir.set(key(f.dirs), []).get(key(f.dirs))!).push(f)
    for (const [at, group] of perDir) {
      const listing = listings.get(at)
      if (!listing) continue
      const matches = matchFiles(listing, group.map((f) => ({ name: f.file.name, size: f.file.size })), droppedFiles.get(at) ?? new Set(), job.claimed)
      matches.forEach((match, i) => {
        if (match) found.set(group[i], match)
      })
    }
    return { files: found, dirs: new Set(dirs.filter((dir) => onBox.has(key(dir.path)))) }
  }

  /** The id of a folder of the drop, made with those above it when the box does not have it. */
  private folderId(job: Job, path: readonly string[]): Promise<string | null> {
    if (path.length === 0) return Promise.resolve(job.dest.id)
    const ids = this.folders.get(job) ?? new Map<string, Promise<string | null>>()
    this.folders.set(job, ids)
    const at = key(path)
    let id = ids.get(at)
    if (!id) {
      const name = path[path.length - 1]
      id = this.folderId(job, path.slice(0, -1))
        .then((parent) => this.backend.createFolder(name, parent))
        .then((folder) => {
          const dir = job.dirs.find((d) => key(d.path) === at)
          if (dir) dir.state = 'made'
          if (path.length === 1 && sameName(folder.name) !== sameName(name)) job.savedAs = folder.name
          return folder.id
        })
      ids.set(at, id)
      id.catch(() => ids.delete(at)) // a retry creates it again
    }
    return id
  }

  private async makeDir(job: Job, dir: UploadDir): Promise<void> {
    dir.state = 'send'
    this.runningDirs += 1
    try {
      await this.folderId(job, dir.path)
      if (dir.state === 'send') dir.state = 'made'
    } catch (cause) {
      const paused = await this.pausesFor(cause)
      // `made`, `cancelled`: decided meanwhile.
      if ((dir.state as UploadDir['state']) === 'send') Object.assign(dir, paused ? { state: 'check' } : { state: 'failed', error: errorKey(cause) })
    } finally {
      this.runningDirs -= 1
      this.publishSoon()
      this.pump()
    }
  }

  private async send(job: Job, f: UploadFile): Promise<void> {
    const controller = new AbortController()
    this.running.set(f, controller)
    Object.assign(f, { state: 'send', loaded: 0, error: null })
    this.publishSoon()
    const mine = () => this.running.get(f) === controller && f.state === 'send'
    let sending = false
    try {
      const parent = await this.folderId(job, f.dirs)
      controller.signal.throwIfAborted()
      sending = true
      const saved = await this.backend.upload(
        f.file,
        parent,
        (loaded) => {
          f.loaded = loaded
          this.publishSoon()
        },
        controller.signal,
      )
      job.claimed.add(saved.id)
      if (mine()) Object.assign(f, { state: 'done', savedAs: saved.name })
    } catch (cause) {
      const paused = controller.signal.aborted || (await this.pausesFor(cause))
      if (mine()) {
        // Cut off: the box may have stored it all the same, so it is compared with the box before it is sent again.
        if (paused) Object.assign(f, { state: job.kind === 'folder' ? 'check' : 'wait', loaded: 0 })
        else {
          // The box answers, yet this request never got there: the browser cannot read the file.
          const unreadable = sending && cause instanceof ApiError && cause.code === 'NETWORK'
          Object.assign(f, { state: 'failed', error: unreadable ? 'error.FILE_UNREADABLE' : errorKey(cause) })
        }
      }
    } finally {
      if (this.running.get(f) === controller) this.running.delete(f)
      this.publishSoon()
      this.pump()
    }
  }

  /** Counts the time spent sending; pauses are left out. */
  private tick(): void {
    const sending = this.pause === null && this.running.size > 0
    if (sending && this.clock.since === null) this.clock = { ms: this.clock.ms, since: Date.now() }
    else if (!sending && this.clock.since !== null) this.clock = { ms: this.clock.ms + Date.now() - this.clock.since, since: null }
    if (!this.jobs.some((job) => this.busy(job))) this.clock = { ms: 0, since: null }
  }

  /** At most four times a second while files move. */
  private publishSoon(): void {
    if (this.publishTimer !== undefined) return
    const wait = this.published + PUBLISH_MS - Date.now()
    if (wait <= 0) this.publish()
    else this.publishTimer = setTimeout(() => this.publish(), wait)
  }

  private publish(): void {
    clearTimeout(this.publishTimer)
    this.publishTimer = undefined
    this.published = Date.now()
    this.tick()
    const first = this.jobs.filter((job) => job.kind === 'folder' && !job.checked)
    const readings = [...this.readings.values()].filter((reading) => reading.shown)
    this.snapshot = {
      rows: this.jobs.filter((job) => job.kind === 'file' || job.checked).map(rowOf),
      reading: readings.length === 0 ? null : { name: readings.length === 1 ? readings[0].name : null, found: readings.reduce((sum, r) => sum + r.found, 0) },
      checking: first.length === 0 ? null : { found: first.reduce((sum, job) => sum + job.files.length, 0) },
      pause: this.pause,
      active: this.jobs.some((job) => this.busy(job)),
      destName: this.jobs[this.jobs.length - 1]?.dest.name ?? '',
      drops: this.drops,
      clock: this.clock,
    }
    this.listeners.forEach((listener) => listener())
  }
}
