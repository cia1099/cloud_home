import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/client'
import type { FileItem } from '../api/files'
import type { Collected } from './collect'
import { durationParts, headerOf, remainingSeconds, type Row } from './model'
import { UploadStore, type Backend } from './store'

interface Box extends Backend {
  items: FileItem[]
  /** Uploads under way, in the order they started. */
  open: { name: string; finish: () => void; fail: (code: string) => void }[]
  started: string[]
  answers: 'ok' | 'drive' | 'gone'
  isOnline: boolean
  hold: boolean
}

/** A box in memory: it numbers a taken name like the real one. With `hold`, uploads wait to be finished by the test. */
function box(limit = 100): Box {
  let sequence = 0
  const add = (name: string, parent_id: string | null, file_type: 'file' | 'folder', size: number) => {
    const dot = file_type === 'folder' ? -1 : name.lastIndexOf('.')
    const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, '']
    let stored = name
    for (let n = 1; self.items.some((i) => i.parent_id === parent_id && i.name === stored); n++) stored = `${stem}(${n})${ext}`
    const item: FileItem = { id: `f${++sequence}`, name: stored, parent_id, file_type, size_bytes: size, mime_type: null, color: null, created_at: '', updated_at: '' }
    self.items.push(item)
    return item
  }
  const self: Box = {
    items: [],
    open: [],
    started: [],
    answers: 'ok',
    isOnline: true,
    hold: false,
    list: async (parent) => self.items.filter((i) => i.parent_id === parent),
    createFolder: async (name, parent) => add(name, parent, 'folder', 0),
    upload: (file, parent, _progress, signal) =>
      new Promise((resolve, reject) => {
        self.started.push(file.name)
        const finish = () => resolve(add(file.name, parent, 'file', file.size))
        const fail = (code: string) => reject(new ApiError(code === 'NETWORK' ? 0 : 500, code, code))
        signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
        if (self.hold) self.open.push({ name: file.name, finish, fail })
        else finish()
      }),
    limit: async () => limit,
    probe: async () => self.answers,
    online: () => self.isOnline,
    albums: async () => [],
    createAlbum: async (name) => ({ id: name, name, kind: 'album', item_count: 0, cover_file_id: null, filter: null }),
    addToAlbum: async () => undefined,
    addFavorites: async () => undefined,
  }
  return self
}

const root = { id: null, name: 'Files' }
/** `drop('D/a.txt', 'D/s/b.txt:5', 'loose', 'D/empty/')`: a size after the colon (default 1), a folder ends in a slash. */
function drop(...paths: string[]): Collected {
  const out: Collected = { files: [], folders: [] }
  const seen = new Set<string>()
  for (const path of paths) {
    const [at, size = '1'] = path.split(':')
    const parts = at.split('/')
    const name = parts.pop()!
    for (let depth = 1; depth <= parts.length; depth++) {
      const dirs = parts.slice(0, depth)
      if (!seen.has(dirs.join('/'))) out.folders.push(dirs)
      seen.add(dirs.join('/'))
    }
    if (name) out.files.push({ file: new File(['x'.repeat(Number(size))], name), dirs: parts })
  }
  return out
}

const settle = () => vi.advanceTimersByTimeAsync(300)
const rows = (store: UploadStore) => store.getSnapshot().rows
const header = (store: UploadStore) => headerOf(store.getSnapshot())
const addsUp = ({ counts: c }: Row) => expect(c.uploaded + c.there + c.failed + c.cancelled + c.large + c.left).toBe(c.found)
const paths = (b: Box) => {
  const path = (item: FileItem): string => (item.parent_id ? `${path(b.items.find((i) => i.id === item.parent_id)!)}/${item.name}` : item.name)
  return b.items.map(path).sort()
}

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe('a dropped folder', () => {
  it('merges at every level, leaves out what is there, numbers another size and makes empty folders', async () => {
    const b = box()
    const store = new UploadStore(b)
    store.add(drop('D/a.txt:3', 'D/s/b.txt:4', 'D/s/c.txt:2'), root)
    await settle()
    expect(rows(store)[0]).toMatchObject({ merge: false, foldersMade: 2, counts: { uploaded: 3, there: 0 } })
    store.clear()

    store.add(drop('D/a.txt:3', 'D/s/b.txt:9', 'D/s/c.txt:2', 'D/s/d.txt', 'D/e/', 'D/big:101'), root)
    await settle()
    const [row] = rows(store)
    expect(row).toMatchObject({ merge: true, foldersMade: 1, largeNames: ['big'], status: 'finished', counts: { found: 5, uploaded: 2, there: 2, large: 1, renamed: 1 } })
    addsUp(row)
    expect(paths(b)).toEqual(['D', 'D/a.txt', 'D/e', 'D/s', 'D/s/b(1).txt', 'D/s/b.txt', 'D/s/c.txt', 'D/s/d.txt'])
    expect(header(store)).toEqual({ state: 'partial', n: 1 })
    expect(store.details(row.id)).toMatchObject({ large: [{ path: 'big', size: 101 }], renamed: [{ path: 's/b.txt', savedAs: 'b(1).txt' }], failed: [] })

    // The same again: no second numbered copy.
    store.add(drop('D/a.txt:3', 'D/s/b.txt:9', 'D/s/c.txt:2', 'D/s/d.txt', 'D/e/'), root)
    await settle()
    expect(rows(store)).toHaveLength(1)
    expect(rows(store)[0].counts).toMatchObject({ uploaded: 0, there: 4 })
    expect(header(store)).toEqual({ state: 'there' })
    expect(b.items).toHaveLength(8)
  })

  it('finds its numbered folder again when a file has the name', async () => {
    const b = box()
    await b.upload(new File(['x'], 'D'), null, () => undefined, new AbortController().signal)
    const store = new UploadStore(b)
    store.add(drop('D/a'), root)
    await settle()
    expect(rows(store)[0]).toMatchObject({ savedAs: 'D(1)', counts: { uploaded: 1 } })
    store.add(drop('D/a'), root)
    await settle()
    expect(rows(store)[0].counts).toMatchObject({ uploaded: 0, there: 1 })
    expect(b.items).toHaveLength(3)
  })

  it('lets a new drop join the row while it is active, ignoring what is queued', async () => {
    const b = box()
    b.hold = true
    const store = new UploadStore(b)
    store.add(drop('D/a', 'D/b', 'D/c'), root)
    await settle()
    store.add(drop('D/a', 'D/c', 'D/d'), root)
    await settle()
    expect(rows(store)).toHaveLength(1)
    expect(rows(store)[0].counts.found).toBe(4)
  })

  it('stops and continues: every file ends in exactly one count', async () => {
    const b = box()
    b.hold = true
    const store = new UploadStore(b)
    store.add(drop('D/a', 'D/b', 'D/c', 'D/d'), root)
    await settle()
    b.open.shift()!.finish()
    await settle()
    store.stop()
    await settle()
    let [row] = rows(store)
    expect(row).toMatchObject({ status: 'stopped', counts: { uploaded: 1, cancelled: 3, left: 0 } })
    addsUp(row)
    expect(header(store)).toEqual({ state: 'stopped' })
    b.hold = false
    store.again(row.id, 'cancelled')
    await settle()
    ;[row] = rows(store)
    expect(row).toMatchObject({ status: 'finished', counts: { uploaded: 4, cancelled: 0 } })
    addsUp(row)
    expect(b.items).toHaveLength(5)
  })

  it('has no row and sends nothing when stopped before it was compared', async () => {
    const b = box()
    b.list = () => new Promise(() => undefined)
    const store = new UploadStore(b)
    store.add(drop('D/a'), root)
    expect(header(store)).toEqual({ state: 'checking' })
    store.stop()
    expect(header(store)).toBeNull()
    expect(b.started).toEqual([])
  })

  it('fails one file and goes on; Retry Failed compares it again', async () => {
    const b = box()
    b.hold = true
    const store = new UploadStore(b)
    store.add(drop('D/a', 'D/b', 'D/c'), root)
    await settle()
    b.open.shift()!.fail('INTERNAL_ERROR')
    await settle()
    b.hold = false
    b.open.splice(0).forEach((upload) => upload.finish())
    await settle()
    let [row] = rows(store)
    expect(row.counts).toMatchObject({ uploaded: 2, failed: 1 })
    expect(store.details(row.id).failed).toEqual([{ path: 'a', error: 'error.INTERNAL_ERROR' }])
    store.again(row.id, 'failed')
    await settle()
    ;[row] = rows(store)
    expect(row.counts).toMatchObject({ uploaded: 3, failed: 0 })
  })
})

describe('pauses', () => {
  async function started() {
    const b = box()
    b.hold = true
    const store = new UploadStore(b)
    store.add(drop('D/a', 'D/b', 'D/c'), root)
    await settle()
    return { b, store }
  }

  it('waits while offline and goes on by itself, checking the interrupted file first', async () => {
    const { b, store } = await started()
    // The box stored the first file, but its answer is lost.
    b.open[0].finish()
    b.isOnline = false
    store.setOnline(false)
    await settle()
    expect(header(store)).toEqual({ state: 'paused' })
    expect(rows(store)[0].counts).toMatchObject({ failed: 0, left: 2 })
    b.isOnline = true
    b.hold = false
    store.setOnline(true)
    await settle()
    expect(rows(store)[0].counts.failed).toBe(0)
    expect(paths(b)).toEqual(['D', 'D/a', 'D/b', 'D/c'])
    addsUp(rows(store)[0])
  })

  it.each([
    ['DRIVE_UNAVAILABLE', 'drive', 'drive'],
    ['NETWORK', 'gone', 'box'],
    ['NETWORK', 'drive', 'drive'],
  ] as const)('pauses on %s (box answers %s) without failing a file, and asks every 5 s', async (code, answers, reason) => {
    const { b, store } = await started()
    b.answers = answers
    b.open[0].fail(code)
    b.open[1].fail(code)
    await settle()
    expect(store.getSnapshot().pause).toBe(reason)
    expect(rows(store)[0].counts).toMatchObject({ failed: 0, left: 3 })
    await vi.advanceTimersByTimeAsync(5000)
    expect(store.getSnapshot().pause).toBe(reason)
    b.answers = 'ok'
    b.hold = false
    await vi.advanceTimersByTimeAsync(5000)
    expect(store.getSnapshot().pause).toBeNull()
    expect(rows(store)[0].counts).toMatchObject({ uploaded: 3, failed: 0 })
  })

  it('makes no folder twice when the answer to making it was lost', async () => {
    const b = box()
    const create = b.createFolder
    let lost = true
    b.createFolder = async (name, parent) => {
      const made = await create(name, parent)
      if (name !== 's' || !lost) return made
      lost = false
      b.answers = 'gone'
      throw new ApiError(0, 'NETWORK', 'lost')
    }
    const store = new UploadStore(b)
    store.add(drop('D/s/a', 'D/s/b', 'D/s/c'), root)
    await settle()
    expect(store.getSnapshot().pause).toBe('box')
    b.answers = 'ok'
    await vi.advanceTimersByTimeAsync(5000)
    await settle()
    expect(paths(b)).toEqual(['D', 'D/s', 'D/s/a', 'D/s/b', 'D/s/c'])
  })

  it('waits for Try Again on a full drive', async () => {
    const { b, store } = await started()
    b.open[0].fail('INSUFFICIENT_STORAGE')
    await settle()
    expect(store.getSnapshot().pause).toBe('full')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(store.getSnapshot().pause).toBe('full')
    b.hold = false
    b.open[1].finish()
    store.resume()
    await settle()
    expect(rows(store)[0].counts).toMatchObject({ uploaded: 3, failed: 0 })
  })

  it('blames the file when the box answers', async () => {
    const { b, store } = await started()
    b.open[0].fail('NETWORK')
    await settle()
    expect(store.getSnapshot().pause).toBeNull()
    expect(store.details(rows(store)[0].id).failed).toEqual([{ path: 'a', error: 'error.FILE_UNREADABLE' }])
  })
})

describe('the queue', () => {
  it('sends two at a time, loose files before the waiting files of a folder', async () => {
    const b = box()
    b.hold = true
    const store = new UploadStore(b)
    store.add(drop('D/a', 'D/b', 'D/c', 'D/d'), root)
    await settle()
    store.add(drop('one.pdf'), root)
    await settle()
    expect(b.started).toEqual(['a', 'b'])
    b.open.shift()!.finish()
    await settle()
    expect(b.started).toEqual(['a', 'b', 'one.pdf'])
  })

  it('tells a loose file over the limit before sending it, and sends a taken name again', async () => {
    const b = box(10)
    const store = new UploadStore(b)
    store.add(drop('big:11', 'a'), root)
    await settle()
    store.add(drop('a'), root)
    await settle()
    expect(rows(store).map((r) => [r.name, r.error, r.savedAs])).toEqual([['big', 'error.PAYLOAD_TOO_LARGE', null], ['a', null, null], ['a', null, null]])
    expect(paths(b)).toEqual(['a', 'a(1)'])
    expect(header(store)).toEqual({ state: 'partial', n: 1 })
  })

  it('publishes the progress of all files at most four times a second', async () => {
    const b = box()
    const store = new UploadStore(b)
    const listener = vi.fn()
    store.subscribe(listener)
    store.add(drop(...Array.from({ length: 2000 }, (_, i) => `D/f${i}`)), root)
    await vi.advanceTimersByTimeAsync(2000)
    expect(rows(store)[0].counts.uploaded).toBe(2000)
    expect(listener.mock.calls.length).toBeLessThanOrEqual(12)
  })

  it('shows the reading of a drop only after 300 ms', async () => {
    const store = new UploadStore(box())
    let done: (found: Collected) => void = () => undefined
    const reader = (_signal: AbortSignal, onFound: (count: number) => void) => {
      onFound(3)
      return new Promise<Collected>((resolve) => (done = resolve))
    }
    void store.read('D', reader, (collected) => store.add(collected, root))
    await vi.advanceTimersByTimeAsync(299)
    expect(header(store)).toBeNull()
    await vi.advanceTimersByTimeAsync(1)
    expect(store.getSnapshot().reading).toEqual({ name: 'D', found: 3 })
    done(drop('D/a'))
    await settle()
    expect(store.getSnapshot().reading).toBeNull()
    expect(rows(store)[0].counts.uploaded).toBe(1)
  })
})

describe('numbers', () => {
  it('estimates the remaining time only with enough data', () => {
    expect(remainingSeconds(0, 100, 5000)).toBeNull()
    expect(remainingSeconds(10, 100, 500)).toBeNull()
    expect(remainingSeconds(100, 100, 5000)).toBeNull()
    expect(remainingSeconds(25, 100, 5000)).toBe(15)
  })

  it('rounds durations to one unit', () => {
    expect(durationParts(0.2)).toEqual({ value: 1, unit: 'second' })
    expect(durationParts(61)).toEqual({ value: 2, unit: 'minute' })
    expect(durationParts(7300)).toEqual({ value: 3, unit: 'hour' })
  })
})
