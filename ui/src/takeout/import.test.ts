import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/client'
import { scanPhotos } from '../upload/scanPhotos'
import { headerOf } from '../upload/model'
import { UploadStore } from '../upload/store'
import { box, type Box } from '../upload/testBox'
import { analyse } from './library'
import { planImport } from './plan'
import { album, collected, data, type Tree } from './testTree'

const Y = 'Takeout/Google Photos/Photos from 2019'
const T = 'Takeout/Google Photos/Trip'
const tree: Tree = {
  [`${Y}/a.jpg`]: 1,
  [`${Y}/a.jpg.json`]: data('a.jpg', '2019-01-31T23:30:00Z', { favorited: true, geoData: { latitude: 1, longitude: 2 } }),
  [`${Y}/b.jpg`]: 2,
  [`${Y}/b.jpg.json`]: data('b.jpg', '2019-07-31T22:30:00Z'),
  [`${Y}/c.mp4`]: 3,
  [`${Y}/d.jpg`]: 4,
  [`${T}/metadata.json`]: album('Trip'),
  [`${T}/a.jpg`]: 1,
  [`${T}/a.jpg.json`]: data('a.jpg', '2019-01-31T23:30:00Z'),
  [`${T}/b.jpg`]: 2,
}

const signal = new AbortController().signal
const settle = () => vi.advanceTimersByTimeAsync(1000)

async function plan(b: Box, monthly: boolean) {
  const library = await analyse(collected(tree), signal)
  return planImport(library, { monthly, onBox: (await scanPhotos(b.list)).files, albums: await b.albums(), limit: 100 })
}

const row = (store: UploadStore) => store.getSnapshot().rows[0]
const stored = (b: Box) => b.items.filter((item) => item.file_type === 'file').map((item) => item.name).sort()
const pathOf = (b: Box, id: string | null): string => {
  const item = b.items.find((i) => i.id === id)
  return item ? `${pathOf(b, item.parent_id)}${item.name}/` : ''
}
const members = (b: Box) => b.shelf.map((a) => [a.name, [...a.members].map((id) => b.items.find((i) => i.id === id)!.name).sort()])

/** The sheet's photos and videos = imported + already there + failed. */
function addsUp(store: UploadStore, planned: { photos: number; videos: number }) {
  const sum = store.summary(row(store).id)!
  expect(sum.photos + sum.videos + sum.there + sum.failed.length).toBe(planned.photos + planned.videos)
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubEnv('TZ', 'Europe/Berlin')
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe('an import', () => {
  it('uploads each photo once, into the month of its local date, and makes albums and favorites', async () => {
    const b = box()
    const sent: unknown[] = []
    const upload = b.upload
    b.upload = (file, parent, progress, abort, given) => (sent.push([file.name, given?.taken && new Date(given.taken).toISOString(), given?.place]), upload(file, parent, progress, abort))
    const store = new UploadStore(b)
    const planned = await plan(b, true)
    expect(planned).toMatchObject({ photos: 3, videos: 1, albums: 1, albumsExisting: 0, favorites: 1, there: 0, bytes: 10 })
    store.importTakeout(planned)
    await settle()

    expect(stored(b)).toEqual(['a.jpg', 'b.jpg', 'c.mp4', 'd.jpg'])
    const at = Object.fromEntries(b.items.filter((i) => i.file_type === 'file').map((i) => [i.name, pathOf(b, i.parent_id)]))
    // Winter and summer: half an hour before midnight UTC is already the next month in Berlin.
    expect(at).toEqual({ 'a.jpg': 'Photos/2019/02/', 'b.jpg': 'Photos/2019/08/', 'c.mp4': 'Photos/2024/05/', 'd.jpg': 'Photos/2024/05/' })
    expect(sent).toContainEqual(['a.jpg', '2019-02-01T00:30:00.000Z', { latitude: 1, longitude: 2 }])
    expect(sent).toContainEqual(['b.jpg', '2019-08-01T00:30:00.000Z', null])
    expect(members(b)).toEqual([['Trip', ['a.jpg', 'b.jpg']]])
    expect(b.favorites.size).toBe(1)
    expect(row(store).status).toBe('finished')
    expect(headerOf(store.getSnapshot())).toEqual({ state: 'done' })
    expect(store.summary(row(store).id)).toMatchObject({ photos: 3, videos: 1, there: 0, albums: 1, albumsExisting: 0, favorites: 1, withoutData: ['Photos from 2019/c.mp4', 'Photos from 2019/d.jpg'] })
    expect(store.summary(row(store).id)!.folderId).toBe(b.items.find((i) => i.name === 'Photos')!.id)
    addsUp(store, planned)
  })

  it('adds nothing twice on a second run, wherever the month setting put the photos', async () => {
    const b = box()
    const first = new UploadStore(b)
    first.importTakeout(await plan(b, true))
    await settle()
    const before = { items: b.items.length, members: members(b) }
    b.started.length = 0

    const planned = await plan(b, false)
    expect(planned).toMatchObject({ there: 4, bytes: 0, albums: 1, albumsExisting: 1 })
    const store = new UploadStore(b)
    store.importTakeout(planned)
    await settle()
    expect(b.started).toEqual([])
    expect({ items: b.items.length, members: members(b) }).toEqual(before)
    expect(headerOf(store.getSnapshot())).toEqual({ state: 'there' })
    expect(store.summary(row(store).id)).toMatchObject({ photos: 0, videos: 0, there: 4, albums: 1, albumsExisting: 1, favorites: 1 })
    addsUp(store, planned)
  })

  it('takes the oldest manual album of a name, and none that is smart', async () => {
    const b = box()
    const oldest = await b.createAlbum('Trip')
    await b.createAlbum('Trip')
    b.shelf.push({ ...b.shelf[0], id: 'smart', kind: 'smart', members: new Set() })
    const store = new UploadStore(b)
    store.importTakeout(await plan(b, false))
    await settle()
    expect(b.shelf).toHaveLength(3)
    expect(b.shelf.find((a) => a.id === oldest.id)!.members.size).toBe(2)
  })

  it('stops, and goes on with what is missing', async () => {
    const b = box()
    b.hold = true
    const store = new UploadStore(b)
    const planned = await plan(b, false)
    store.importTakeout(planned)
    await settle()
    b.open.shift()!.finish()
    await settle()
    store.stop()
    await settle()
    expect(row(store)).toMatchObject({ status: 'stopped', counts: { uploaded: 1, cancelled: 3 } })
    expect(headerOf(store.getSnapshot())).toEqual({ state: 'stopped' })
    expect(b.shelf).toEqual([])

    b.hold = false
    store.again(row(store).id, 'cancelled')
    await settle()
    expect(stored(b)).toEqual(['a.jpg', 'b.jpg', 'c.mp4', 'd.jpg'])
    expect(members(b)).toEqual([['Trip', ['a.jpg', 'b.jpg']]])
    addsUp(store, planned)
  })

  it('pauses the albums while the box is away and writes them once when it is back', async () => {
    const b = box()
    const add = b.addToAlbum
    let away = true
    b.addToAlbum = async (id, ids) => {
      if (away) {
        b.answers = 'gone'
        throw new ApiError(0, 'NETWORK', 'gone')
      }
      return add(id, ids)
    }
    const store = new UploadStore(b)
    store.importTakeout(await plan(b, false))
    await settle()
    expect(store.getSnapshot()).toMatchObject({ pause: 'box', active: true })
    expect(row(store).status).toBe('finishing')
    away = false
    b.answers = 'ok'
    await vi.advanceTimersByTimeAsync(6000)
    expect(b.shelf).toHaveLength(1)
    expect(members(b)).toEqual([['Trip', ['a.jpg', 'b.jpg']]])
    expect(row(store).status).toBe('finished')
  })

  it('counts failed files and albums, and Retry Failed finishes the job', async () => {
    const b = box()
    const create = b.createAlbum
    b.createAlbum = async () => Promise.reject(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    b.hold = true
    const store = new UploadStore(b)
    const planned = await plan(b, false)
    store.importTakeout(planned)
    await settle()
    b.open.shift()!.fail('INTERNAL_ERROR')
    b.hold = false
    b.open.shift()!.finish()
    await settle()
    expect(headerOf(store.getSnapshot())).toEqual({ state: 'partial', n: 2 })
    expect(store.summary(row(store).id)).toMatchObject({ failed: [{ path: expect.stringContaining('Photos from 2019/') }], albums: 0, albumsFailed: [{ name: 'Trip', error: 'error.INTERNAL_ERROR' }] })
    addsUp(store, planned)

    b.createAlbum = create
    store.again(row(store).id, 'failed')
    await settle()
    expect(headerOf(store.getSnapshot())).toEqual({ state: 'done' })
    expect(stored(b)).toEqual(['a.jpg', 'b.jpg', 'c.mp4', 'd.jpg'])
    expect(members(b)).toEqual([['Trip', ['a.jpg', 'b.jpg']]])
    addsUp(store, planned)
  })

  it('counts a file over the limit as failed, so the sum still holds', async () => {
    const b = box(3)
    const store = new UploadStore(b)
    const planned = await plan(b, false)
    store.importTakeout(planned)
    await settle()
    expect(store.summary(row(store).id)!.failed).toEqual([{ path: 'Photos from 2019/d.jpg', error: 'error.PAYLOAD_TOO_LARGE' }])
    // Neither is it "without Google's data": that says what was imported.
    expect(store.summary(row(store).id)!.withoutData).toEqual(['Photos from 2019/c.mp4'])
    expect(row(store).retry).toBe(false)
    addsUp(store, planned)

    // A second run finds the rest on the box: nothing was imported, so nothing is listed.
    const again = new UploadStore(b)
    again.importTakeout(await plan(b, false))
    await settle()
    expect(again.summary(row(again).id)).toMatchObject({ there: 3, withoutData: [] })
  })

  it('takes what a second drop of the export adds into the running import', async () => {
    const b = box()
    b.hold = true
    const store = new UploadStore(b)
    const planned = await plan(b, false)
    store.importTakeout({ ...planned, files: planned.files.slice(0, 3) })
    await settle()
    store.importTakeout(planned)
    await settle()
    b.hold = false
    for (const open of b.open.splice(0)) open.finish()
    await settle()
    expect(store.getSnapshot().rows).toHaveLength(1)
    expect(stored(b)).toEqual(['a.jpg', 'b.jpg', 'c.mp4', 'd.jpg'])
  })
})

it('compares 10,000 photos on the box with an export of 10,000 in well under a second', async () => {
  vi.useRealTimers()
  // The worst case for names: the same numbers over and over, each time another photo.
  const items = Array.from({ length: 10_000 }, (_, i) => ({ file: new File([], `IMG_${i % 500}.jpg`), dirs: [], video: false, taken: null, place: null, albums: [], favorite: false, data: false }))
  const onBox = items.map((item, i) => ({
    id: `f${i}`,
    name: i < 500 ? item.file.name : item.file.name.replace('.jpg', `(${Math.floor(i / 500)}).jpg`),
    file_type: 'file' as const,
    size_bytes: 0,
    mime_type: 'image/jpeg',
    parent_id: null,
    color: null,
    created_at: '',
    updated_at: '',
  }))
  const library = { items, withoutData: [], other: [], trashed: 0, descriptions: 0, hasData: false, zips: 0, orphans: 0, pictures: 0, picturesWithoutData: 0 }
  const start = performance.now()
  const planned = await planImport(library, { monthly: true, onBox, albums: [], limit: 100 })
  const took = performance.now() - start
  console.log(`10,000 against 10,000: ${Math.round(took)} ms`)
  expect(planned.there).toBe(10_000)
  expect(took).toBeLessThan(1000)
})
