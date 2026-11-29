import { afterEach, describe, expect, it, vi } from 'vitest'
import { addToAlbum, batchTrash, createAlbum, fetchLargest, listAlbums, removeFavorites, removeFromAlbum, setAlbumCover, unhidePhotos } from './collections'
import { fetchPhotoCount, filterParams } from './photos'

function respond(body: unknown): void {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: body }), { status: 200 })))
}
const lastCall = () => {
  const [url, init] = vi.mocked(fetch).mock.calls[0]
  return { url: String(url), method: init?.method, body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined }
}

afterEach(() => vi.unstubAllGlobals())

describe('filterParams', () => {
  it('writes the filters in a stable order and leaves out empty ones', () => {
    const params = filterParams({ place: 'Paris, FR', camera: '', category: 'screenshots', favorite: true, from: '2026-01-01' })
    expect(params.toString()).toBe('category=screenshots&from=2026-01-01&place=Paris%2C+FR&favorite=true')
  })

  it('keeps favorite=false out of the query and passes hidden=only', () => {
    expect(filterParams({ favorite: false }).toString()).toBe('')
    expect(filterParams({ hidden: 'only' }).toString()).toBe('hidden=only')
  })
})

describe('album and mark endpoints', () => {
  it('removes with a DELETE that carries the ids in a JSON body', async () => {
    respond({ changed: 2 })
    await expect(removeFromAlbum('a/1', ['x', 'y'])).resolves.toEqual({ changed: 2 })
    expect(lastCall()).toEqual({ url: '/api/v1/photos/albums/a%2F1/items', method: 'DELETE', body: { file_ids: ['x', 'y'] } })
  })

  it('uses DELETE with file_ids for unfavorite and unhide too', async () => {
    respond({ changed: 1 })
    await removeFavorites(['x'])
    expect(lastCall()).toMatchObject({ url: '/api/v1/photos/favorites', method: 'DELETE', body: { file_ids: ['x'] } })
    vi.mocked(fetch).mockClear()
    await unhidePhotos(['x'])
    expect(lastCall()).toMatchObject({ url: '/api/v1/photos/hidden', method: 'DELETE' })
  })

  it('adds to an album, sets and clears the cover, and creates a smart album with its filter', async () => {
    respond({ changed: 1 })
    await addToAlbum('a', ['x'])
    expect(lastCall()).toMatchObject({ url: '/api/v1/photos/albums/a/items', method: 'POST', body: { file_ids: ['x'] } })
    vi.mocked(fetch).mockClear()
    await setAlbumCover('a', null)
    expect(lastCall()).toMatchObject({ url: '/api/v1/photos/albums/a/cover', method: 'PUT', body: { file_id: null } })
    vi.mocked(fetch).mockClear()
    await createAlbum('Trips', { camera: 'Canon EOS R5', favorite: true })
    expect(lastCall()).toMatchObject({ url: '/api/v1/photos/albums', method: 'POST', body: { name: 'Trips', filter: { camera: 'Canon EOS R5', favorite: true } } })
  })

  it('moves photos to the trash in one request and returns the entries to restore', async () => {
    respond({ items: [{ id: 'x', parent_id: null, trash_id: 't1' }] })
    await expect(batchTrash(['x'])).resolves.toEqual([{ id: 'x', parent_id: null, trash_id: 't1' }])
    expect(lastCall()).toMatchObject({ url: '/api/v1/files/batch-delete', method: 'POST', body: { ids: ['x'] } })
  })

  it('counts photos with the same filters as the list', async () => {
    respond({ total: 58 })
    await expect(fetchPhotoCount({ album: 'a' })).resolves.toBe(58)
    expect(lastCall().url).toBe('/api/v1/photos/count?album=a')
  })
})

describe('list endpoints answer with a bare array in { data }', () => {
  it('reads the albums list', async () => {
    const album = { id: 'a1', name: 'Trip', kind: 'album', item_count: 3, cover_file_id: null, filter: null }
    respond([album])
    await expect(listAlbums()).resolves.toEqual([album])
    expect(lastCall().url).toBe('/api/v1/photos/albums')
  })

  it('reads the largest photos', async () => {
    respond([{ id: 'p1', name: 'big.jpg' }])
    await expect(fetchLargest(12)).resolves.toEqual([{ id: 'p1', name: 'big.jpg' }])
    expect(lastCall().url).toBe('/api/v1/photos/largest?limit=12')
  })
})
