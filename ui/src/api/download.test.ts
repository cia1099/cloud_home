import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './client'
import { DEFAULT_DOWNLOAD_LIMIT as LIMIT, DOWNLOAD_LIMIT_KEY, downloadArchive, downloadSeparately, planDownload, readDownloadLimit } from './download'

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

  it('stops the request and discards the file when cancelled before the answer', async () => {
    const out = sink()
    vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('', 'AbortError'))))))
    const controller = new AbortController()
    const result = downloadArchive(['a'], 'zip', 'x', { signal: controller.signal })
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled())
    controller.abort()
    await expect(result).rejects.toMatchObject({ name: 'AbortError' })
    expect(out.abort).toHaveBeenCalled()
  })

  it('says that the download did not finish when the body breaks off on its way to the file', async () => {
    const out = sink()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(breaking().body)))
    const { finished } = await downloadArchive(['a'], 'zip', 'x')
    await expect(finished).rejects.toMatchObject({ code: 'DOWNLOAD_INCOMPLETE' })
    expect(out.abort).toHaveBeenCalled()
  })
})

/** A body the test feeds by hand, and breaks. */
function breaking() {
  let controller!: ReadableStreamDefaultController<Uint8Array>
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (controller = c) })
  setTimeout(() => (controller.enqueue(new Uint8Array([1])), controller.error(new TypeError('network'))))
  return { body }
}

describe('downloadArchive without a save picker', () => {
  function page() {
    const click = vi.fn()
    vi.stubGlobal('window', {})
    vi.stubGlobal('document', { createElement: () => ({ click }) })
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() })
    return { click, saved: () => vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob }
  }
  /** A body that gives one chunk and then waits, until the signal aborts it. */
  const waiting = (signal?: AbortSignal | null) =>
    new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new Uint8Array([1, 2]))
        signal?.addEventListener('abort', () => c.error(new DOMException('', 'AbortError')))
      },
    })

  it('saves the whole body and reports what has arrived', async () => {
    const out = page()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'application/zip' } })))
    const onProgress = vi.fn()
    await downloadArchive(['a'], 'zip', 'x', { onProgress })
    expect(onProgress).toHaveBeenCalledWith(3)
    expect(out.click).toHaveBeenCalled()
    expect([out.saved().size, out.saved().type]).toEqual([3, 'application/zip'])
  })

  it('saves nothing when cancelled while the body arrives', async () => {
    const out = page()
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => new Response(waiting(init.signal))))
    const controller = new AbortController()
    const result = downloadArchive(['a'], 'zip', 'x', { signal: controller.signal, onProgress: () => controller.abort() })
    await expect(result).rejects.toMatchObject({ name: 'AbortError' })
    expect(out.click).not.toHaveBeenCalled()
  })

  it('saves nothing and says that the download did not finish when the body breaks off', async () => {
    const out = page()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(breaking().body)))
    await expect(downloadArchive(['a'], 'zip', 'x')).rejects.toMatchObject({ code: 'DOWNLOAD_INCOMPLETE' })
    expect(out.click).not.toHaveBeenCalled()
  })
})

describe('planDownload', () => {
  const file = (size_bytes: number) => ({ file_type: 'file' as const, size_bytes })

  it('sends files one by one up to the limit, however many, and the limit itself still goes one by one', () => {
    expect(planDownload([file(5), file(LIMIT - 5)])).toBe('files')
    expect(planDownload(Array.from({ length: 50 }, () => file(1)))).toBe('files')
    expect(planDownload([{ size_bytes: 3 }, { size_bytes: 4 }])).toBe('files') // photos have no file_type
  })

  it('packs a selection above the limit', () => {
    expect(planDownload([file(LIMIT / 2), file(LIMIT / 2 + 1)])).toBe('archive')
    expect(planDownload([file(LIMIT * 2)])).toBe('archive')
  })

  it('packs a selection with a folder, however small', () => {
    expect(planDownload([file(1), { file_type: 'folder', size_bytes: 0 }])).toBe('archive')
  })

  it('takes the limit from Settings (this device)', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null })
    expect(readDownloadLimit()).toBe(LIMIT)
    store.set(DOWNLOAD_LIMIT_KEY, String(250 * 1000 ** 2))
    expect(planDownload([file(300 * 1000 ** 2)])).toBe('archive')
    store.set(DOWNLOAD_LIMIT_KEY, String(5 * 1000 ** 3))
    expect(planDownload([file(3 * 1000 ** 3)])).toBe('files')
    store.set(DOWNLOAD_LIMIT_KEY, '12345') // not one of the offered steps
    expect(readDownloadLimit()).toBe(LIMIT)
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
