import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './client'
import { downloadArchive, downloadSeparately, MAX_SEPARATE_FILES, planDownload, SEPARATE_BYTES_LIMIT } from './download'

function sink() {
  const chunks: Uint8Array[] = []
  const abort = vi.fn()
  const writable = new WritableStream<Uint8Array>({ write: (chunk) => void chunks.push(chunk), abort })
  const showSaveFilePicker = vi.fn(async () => ({ createWritable: async () => writable }))
  vi.stubGlobal('window', { showSaveFilePicker })
  return { chunks, abort, showSaveFilePicker }
}

afterEach(() => vi.unstubAllGlobals())

describe('downloadArchive', () => {
  it('posts ids and format, then streams the body into the chosen file', async () => {
    const out = sink()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([1, 2, 3]))))
    const { finished } = await downloadArchive(['a', 'b'], 'tar.gz', 'Photos')
    await finished
    expect(out.showSaveFilePicker).toHaveBeenCalledWith({ suggestedName: 'Photos.tar.gz' })
    const [url, init] = vi.mocked(fetch).mock.calls[0]
    expect(url).toBe('/api/v1/files/download')
    expect(JSON.parse(init?.body as string)).toEqual({ ids: ['a', 'b'], format: 'tar.gz' })
    expect(out.chunks.flatMap((c) => [...c])).toEqual([1, 2, 3])
  })

  it('surfaces the API error code and discards the half-opened file', async () => {
    const out = sink()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'x' } }), { status: 404 })))
    await expect(downloadArchive(['a'], 'zip', 'x')).rejects.toMatchObject({ code: 'NOT_FOUND' } satisfies Partial<ApiError>)
    expect(out.abort).toHaveBeenCalled()
  })
})

describe('planDownload', () => {
  const file = (size_bytes: number) => ({ file_type: 'file' as const, size_bytes })

  it('sends a few files below 1 GB one by one', () => {
    expect(planDownload([file(5), file(SEPARATE_BYTES_LIMIT - 10)])).toBe('files')
    expect(planDownload(Array.from({ length: MAX_SEPARATE_FILES }, () => file(1)))).toBe('files')
    expect(planDownload([{ size_bytes: 3 }, { size_bytes: 4 }])).toBe('files') // photos have no file_type
  })

  it('packs a selection of 1 GB or more, with the limit itself already an archive', () => {
    expect(planDownload([file(SEPARATE_BYTES_LIMIT / 2), file(SEPARATE_BYTES_LIMIT / 2)])).toBe('archive')
    expect(planDownload([file(SEPARATE_BYTES_LIMIT * 2)])).toBe('archive')
  })

  it('packs a selection with a folder, however small', () => {
    expect(planDownload([file(1), { file_type: 'folder', size_bytes: 0 }])).toBe('archive')
  })

  it('packs 11 files', () => {
    expect(planDownload(Array.from({ length: MAX_SEPARATE_FILES + 1 }, () => file(1)))).toBe('archive')
  })
})

describe('downloadSeparately', () => {
  it('starts every file in order with a pause, and counts as a running download meanwhile', async () => {
    vi.useFakeTimers()
    const hrefs: string[] = []
    const link = { href: '', download: '', click: () => void hrefs.push(link.href), remove: () => undefined }
    vi.stubGlobal('window', { setTimeout: globalThis.setTimeout.bind(globalThis) })
    vi.stubGlobal('document', { createElement: () => link, body: { append: () => undefined } })
    const done = downloadSeparately([{ name: 'a', href: '/a' }, { name: 'b', href: '/b' }, { name: 'c', href: '/c' }])
    expect(hrefs).toEqual(['/a'])
    await vi.advanceTimersByTimeAsync(1000)
    await done
    expect(hrefs).toEqual(['/a', '/b', '/c'])
    vi.useRealTimers()
  })
})
