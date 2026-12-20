import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SeparateFile } from './download'
import { fetchFiles, pickFolder, planSave, saveToFolder, shareFiles, type DirectoryHandle, type FileProgress } from './saveMany'

const photo = (name: string, mime = 'image/jpeg'): SeparateFile => ({ name, href: `/f/${name}`, mime })
const doc = (name: string): SeparateFile => ({ name, href: `/f/${name}`, mime: 'application/pdf' })

function env({ coarse, share = true, canShare = true, picker = false }: { coarse: boolean; share?: boolean; canShare?: boolean; picker?: boolean }) {
  vi.stubGlobal('window', { matchMedia: () => ({ matches: coarse }), ...(picker ? { showDirectoryPicker: vi.fn() } : {}) })
  vi.stubGlobal('navigator', { ...(share ? { share: vi.fn(async () => undefined) } : {}), canShare: vi.fn(() => canShare) })
}

afterEach(() => vi.unstubAllGlobals())

describe('planSave', () => {
  it('a phone shares images and videos through the share sheet', () => {
    env({ coarse: true })
    expect(planSave([photo('a.jpg'), photo('b.mov', 'video/quicktime')])).toBe('share')
  })

  it('a phone downloads one by one when any file is not an image or video, or the sheet cannot take them', () => {
    env({ coarse: true })
    expect(planSave([photo('a.jpg'), doc('b.pdf')])).toBe('separate')
    env({ coarse: true, canShare: false })
    expect(planSave([photo('a.jpg'), photo('b.jpg')])).toBe('separate')
    env({ coarse: true, share: false })
    expect(planSave([photo('a.jpg'), photo('b.jpg')])).toBe('separate')
  })

  it('a computer with a directory picker saves into a folder, any files; others go one by one', () => {
    env({ coarse: false, picker: true })
    expect(planSave([photo('a.jpg'), doc('b.pdf')])).toBe('folder')
    env({ coarse: false })
    expect(planSave([photo('a.jpg'), doc('b.pdf')])).toBe('separate')
  })

  it('never offers the folder picker on a phone', () => {
    env({ coarse: true, picker: true })
    expect(planSave([doc('b.pdf'), doc('c.pdf')])).toBe('separate')
  })
})

describe('shareFiles', () => {
  const files = [new File(['x'], 'a.jpg', { type: 'image/jpeg' })]
  const rejectWith = (name: string) => vi.stubGlobal('navigator', { share: vi.fn(async () => Promise.reject(new DOMException('x', name))) })

  it('shares the files', async () => {
    env({ coarse: true })
    expect(await shareFiles(files)).toBe('shared')
    expect(vi.mocked(navigator.share)).toHaveBeenCalledWith({ files })
  })

  it('treats closing the sheet as a choice, not an error', async () => {
    rejectWith('AbortError')
    expect(await shareFiles(files)).toBe('cancelled')
  })

  it('asks for a new tap when the activation ran out', async () => {
    rejectWith('NotAllowedError')
    expect(await shareFiles(files)).toBe('needs-tap')
  })

  it('lets other failures through', async () => {
    rejectWith('DataError')
    await expect(shareFiles(files)).rejects.toMatchObject({ name: 'DataError' })
  })
})

describe('fetchFiles', () => {
  it('fetches every file as a File with its name and type', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([1, 2]), { headers: { 'Content-Type': 'image/png' } })))
    const [file] = await fetchFiles([photo('a.png', 'image/png')])
    expect(file.name).toBe('a.png')
    expect(file.type).toBe('image/png')
    expect(file.size).toBe(2)
  })

  it('reports the items and bytes fetched, with the total when every size is known', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([1, 2, 3, 4]))))
    const seen: { items: number; loaded: number; total: number }[] = []
    await fetchFiles([{ ...photo('a.png'), size: 4 }, { ...photo('b.png'), size: 4 }], undefined, (p) => seen.push(p))
    expect(seen.at(-1)).toEqual({ items: 2, loaded: 8, total: 8 })
    seen.length = 0
    await fetchFiles([{ ...photo('a.png'), size: 4 }, photo('b.png')], undefined, (p) => seen.push(p))
    expect(seen.at(-1)?.total).toBe(0)
  })

  it('fails with the API error when one file is refused', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'x' } }), { status: 404 })))
    await expect(fetchFiles([photo('a.png')])).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
})

/** A folder that records what is written, already holds `existing`, and renames (`move`) unless `move` is false. */
function folder(existing: string[], { move = true }: { move?: boolean } = {}) {
  const files = new Map<string, number[]>(existing.map((name) => [name, []]))
  const aborted: string[] = []
  const handle: DirectoryHandle = {
    name: 'Trips',
    removeEntry: async (name) => {
      files.delete(name)
    },
    getFileHandle: async (name, options) => {
      if (!files.has(name)) {
        if (!options?.create) throw new DOMException('missing', 'NotFoundError')
        files.set(name, [])
      }
      return {
        ...(move
          ? {
              move: async (to: string) => {
                files.set(to, files.get(name) ?? [])
                files.delete(name)
              },
            }
          : {}),
        createWritable: async () => {
          const bytes: number[] = []
          files.set(name, bytes)
          return new WritableStream<Uint8Array>({ write: (chunk) => void bytes.push(...chunk), abort: () => void aborted.push(name) })
        },
      }
    },
  }
  return { files, aborted, handle }
}

const run = (out: ReturnType<typeof folder>, list: SeparateFile[], signal = new AbortController().signal) => {
  const events: string[] = []
  const last = new Map<string, FileProgress>()
  return saveToFolder(
    out.handle,
    list,
    (file, progress) => {
      last.set(file.name, progress)
      if (progress.state !== 'saving' || progress.loaded === 0) events.push(`${file.name}:${progress.state}`)
    },
    signal,
  ).then(() => ({ events, last }))
}

describe('saveToFolder', () => {
  it('streams each file under a temporary name, renames it when complete, adds (1) on a name clash', async () => {
    const out = folder(['a.txt'])
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([7, 8]))))
    const { events, last } = await run(out, [doc('a.txt'), doc('b.txt')])
    expect([...out.files.keys()].sort()).toEqual(['a (1).txt', 'a.txt', 'b.txt'])
    expect(out.files.get('b.txt')).toEqual([7, 8])
    expect(events).toEqual(['a.txt:saving', 'a.txt:done', 'b.txt:saving', 'b.txt:done'])
    expect(last.get('b.txt')?.state).toBe('done')
  })

  it('reports the bytes written so far', async () => {
    const out = folder([])
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([1, 2, 3]))))
    const loaded: number[] = []
    await saveToFolder(out.handle, [doc('a.txt')], (_file, p) => loaded.push(p.loaded), new AbortController().signal)
    expect(loaded).toContain(3)
  })

  it('counts up past a taken (1), and handles names without an extension', async () => {
    const out = folder(['a.txt', 'a (1).txt', 'README'])
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([1]))))
    await run(out, [doc('a.txt'), doc('README')])
    expect([...out.files.keys()].sort()).toEqual(['README', 'README (1)', 'a (1).txt', 'a (2).txt', 'a.txt'])
  })

  it('writes under the final name without rename support, and removes it after a failure', async () => {
    const out = folder([], { move: false })
    vi.stubGlobal('fetch', vi.fn(async (href: string) => (href.endsWith('bad.txt') ? new Response('{}', { status: 500 }) : new Response(new Uint8Array([1])))))
    const { last } = await run(out, [doc('bad.txt'), doc('ok.txt')])
    expect([...out.files.keys()]).toEqual(['ok.txt'])
    expect(last.get('bad.txt')).toMatchObject({ state: 'failed', reason: 'conn' })
    expect(last.get('ok.txt')?.state).toBe('done')
  })

  it('marks a failing file, removes its temporary file and carries on with the rest', async () => {
    const out = folder([])
    vi.stubGlobal('fetch', vi.fn(async (href: string) => (href.endsWith('bad.txt') ? new Response('{}', { status: 500 }) : new Response(new Uint8Array([1])))))
    const { last } = await run(out, [doc('bad.txt'), doc('ok.txt')])
    expect(last.get('bad.txt')?.state).toBe('failed')
    expect(last.get('ok.txt')?.state).toBe('done')
    expect([...out.files.keys()]).toEqual(['ok.txt'])
    expect(out.aborted).toEqual(['bad.txt.part'])
  })

  it('blames the folder when the write is refused', async () => {
    const out = folder([])
    const refusing = {
      ...out.handle,
      getFileHandle: async (_name: string, options?: { create: boolean }) => {
        if (!options?.create) throw new DOMException('missing', 'NotFoundError')
        return { move: async () => undefined, createWritable: async () => Promise.reject(new DOMException('full', 'QuotaExceededError')) }
      },
    } as unknown as DirectoryHandle
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([1]))))
    const last = new Map<string, FileProgress>()
    await saveToFolder(refusing, [doc('a.txt')], (file, progress) => last.set(file.name, progress), new AbortController().signal)
    expect(last.get('a.txt')).toMatchObject({ state: 'failed', reason: 'disk' })
  })

  it('a cancelled save leaves no half file and does not start the next one', async () => {
    const out = folder([])
    const controller = new AbortController()
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_href: string, init?: RequestInit) => {
        const body = new ReadableStream<Uint8Array>({
          start(stream) {
            stream.enqueue(new Uint8Array([1]))
            init?.signal?.addEventListener('abort', () => stream.error(new DOMException('x', 'AbortError')))
          },
        })
        queueMicrotask(() => setTimeout(() => controller.abort(), 0))
        return new Response(body)
      }),
    )
    const { last } = await run(out, [doc('a.txt'), doc('b.txt')], controller.signal)
    expect([...out.files.keys()]).toEqual([])
    expect(last.has('b.txt')).toBe(false)
    expect(last.get('a.txt')?.state).toBe('saving')
  })
})

describe('pickFolder', () => {
  it('returns null when the person closes the picker', async () => {
    vi.stubGlobal('window', { showDirectoryPicker: vi.fn(async () => Promise.reject(new DOMException('x', 'AbortError'))) })
    expect(await pickFolder()).toBeNull()
  })

  it('asks for read and write access', async () => {
    const handle = {}
    const showDirectoryPicker = vi.fn(async () => handle)
    vi.stubGlobal('window', { showDirectoryPicker })
    expect(await pickFolder()).toBe(handle)
    expect(showDirectoryPicker).toHaveBeenCalledWith({ mode: 'readwrite' })
  })
})
