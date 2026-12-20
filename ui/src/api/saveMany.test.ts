import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SeparateFile } from './download'
import { fetchFiles, pickFolder, planSave, saveToFolder, shareFiles } from './saveMany'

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

  it('fails with the API error when one file is refused', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'x' } }), { status: 404 })))
    await expect(fetchFiles([photo('a.png')])).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
})

/** A folder that records what is written and already holds `existing`. */
function folder(existing: string[]) {
  const written = new Map<string, number[]>()
  const aborted: string[] = []
  const taken = new Set(existing)
  return {
    written,
    aborted,
    handle: {
      getFileHandle: async (name: string, options?: { create: boolean }) => {
        if (!options?.create && !taken.has(name)) throw new DOMException('missing', 'NotFoundError')
        return {
          createWritable: async () => {
            taken.add(name)
            const bytes: number[] = []
            written.set(name, bytes)
            return new WritableStream<Uint8Array>({ write: (chunk) => void bytes.push(...chunk), abort: () => void aborted.push(name) })
          },
        }
      },
    },
  }
}

describe('saveToFolder', () => {
  it('streams each file into the folder, adds (1) on a name clash, and reports progress', async () => {
    const out = folder(['a.txt'])
    vi.stubGlobal('fetch', vi.fn(async (href: string) => new Response(new Uint8Array([href.length]))))
    const events: string[] = []
    await saveToFolder(out.handle, [doc('a.txt'), doc('b.txt')], (file, state) => events.push(`${file.name}:${state}`))
    expect([...out.written.keys()]).toEqual(['a (1).txt', 'b.txt'])
    expect(events).toEqual(['a.txt:saving', 'a.txt:done', 'b.txt:saving', 'b.txt:done'])
  })

  it('counts up past a taken (1), and handles names without an extension', async () => {
    const out = folder(['a.txt', 'a (1).txt', 'README'])
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([1]))))
    await saveToFolder(out.handle, [doc('a.txt'), doc('README')], () => undefined)
    expect([...out.written.keys()]).toEqual(['a (2).txt', 'README (1)'])
  })

  it('marks a failing file, discards its half-written file and carries on with the rest', async () => {
    const out = folder([])
    vi.stubGlobal('fetch', vi.fn(async (href: string) => (href.endsWith('bad.txt') ? new Response('{}', { status: 500 }) : new Response(new Uint8Array([1])))))
    const states = new Map<string, string>()
    await saveToFolder(out.handle, [doc('bad.txt'), doc('ok.txt')], (file, state) => states.set(file.name, state))
    expect(states.get('bad.txt')).toBe('failed')
    expect(states.get('ok.txt')).toBe('done')
    expect(out.aborted).toEqual(['bad.txt'])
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
