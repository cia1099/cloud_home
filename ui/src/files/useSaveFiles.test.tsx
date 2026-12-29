// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nContext } from '../i18n/useI18n'
import { i18n, stubDialog } from '../update/testSupport'
import { ToastContext } from '../toast/useToast'
import { ApiError } from '../api/client'
import { en } from '../i18n/messages/en'
import type { SeparateFile } from '../api/download'
import { useSaveFiles } from './useSaveFiles'

const photos: SeparateFile[] = [
  { name: 'a.jpg', href: '/f/a', mime: 'image/jpeg' },
  { name: 'b.mov', href: '/f/b', mime: 'video/quicktime' },
]

function Harness({ files, onZip }: { files: SeparateFile[]; onZip?: () => Promise<void> }) {
  const saver = useSaveFiles()
  return (
    <>
      <button type="button" onClick={() => void saver.start(files, onZip)}>
        go
      </button>
      {saver.panel}
    </>
  )
}

const toasts: string[] = []
const show = (files = photos, onZip?: () => Promise<void>, locale: 'en' | 'zh-Hans' | 'zh-Hant' = 'en') =>
  render(
    <I18nContext value={i18n(locale)}>
      <ToastContext value={(toast) => toasts.push(toast.text)}>
        <Harness files={files} onZip={onZip} />
      </ToastContext>
    </I18nContext>,
  )

let share: ReturnType<typeof vi.fn>
beforeEach(() => {
  toasts.length = 0
  stubDialog()
  share = vi.fn(async () => undefined)
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }))
  vi.stubGlobal('navigator', { share, canShare: () => true })
  vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([1]))))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('useSaveFiles on a phone', () => {
  it('opens the share sheet with the fetched files and shows nothing afterwards', async () => {
    show()
    fireEvent.click(screen.getByText('go'))
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1))
    const { files } = share.mock.calls[0][0] as { files: File[] }
    expect(files.map((f) => f.name)).toEqual(['a.jpg', 'b.mov'])
    await waitFor(() => expect(screen.queryByRole('dialog', { hidden: true })).toBeNull())
  })

  it('shows a Share button when the tap expired, and shares from the second tap', async () => {
    share.mockRejectedValueOnce(new DOMException('x', 'NotAllowedError'))
    show()
    fireEvent.click(screen.getByText('go'))
    const button = await screen.findByRole('button', { name: 'Share', hidden: true })
    expect(screen.getByRole('heading', { name: 'Ready to save 2 items', hidden: true })).toBeTruthy()
    await act(async () => fireEvent.click(button))
    expect(share).toHaveBeenCalledTimes(2)
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Share', hidden: true })).toBeNull())
  })

  it('closing the share sheet is not an error and starts no download', async () => {
    share.mockRejectedValueOnce(new DOMException('x', 'AbortError'))
    show()
    fireEvent.click(screen.getByText('go'))
    await waitFor(() => expect(share).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByRole('dialog', { hidden: true })).toBeNull())
  })

  it('lists the files to start by hand when the images cannot be shared', async () => {
    vi.stubGlobal('navigator', { share, canShare: () => false })
    show()
    fireEvent.click(screen.getByText('go'))
    expect(await screen.findByText('Downloading 2 files')).toBeTruthy()
    expect(share).not.toHaveBeenCalled()
  })

  it('shows the Preparing sheet with progress and Cancel, then drops the files on Cancel', async () => {
    let release: () => void = () => undefined
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_href: string, init?: RequestInit) => {
        const body = new ReadableStream<Uint8Array>({
          async start(stream) {
            stream.enqueue(new Uint8Array(40))
            await new Promise<void>((resolve) => {
              release = resolve
              init?.signal?.addEventListener('abort', () => resolve())
            })
            stream.close()
          },
        })
        return new Response(body)
      }),
    )
    show([
      { ...photos[0], size: 100 },
      { ...photos[1], size: 100 },
    ])
    fireEvent.click(screen.getByText('go'))
    expect(await screen.findByRole('heading', { name: 'Preparing 2 items', hidden: true })).toBeTruthy()
    await waitFor(() => expect(screen.getByRole('status', { hidden: true }).textContent).toBe('0 of 2 items · 80 bytes of 200 bytes'))
    expect(screen.getByText('Keep this page open until it is ready.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel', hidden: true }))
    await waitFor(() => expect(screen.queryByRole('dialog', { hidden: true })).toBeNull())
    release()
    expect(share).not.toHaveBeenCalled()
  })

  it('focuses the large Share button on the Ready sheet, and keeps the sheet when the system sheet is dismissed', async () => {
    share.mockRejectedValueOnce(new DOMException('x', 'NotAllowedError')).mockRejectedValueOnce(new DOMException('x', 'AbortError'))
    show()
    fireEvent.click(screen.getByText('go'))
    const button = await screen.findByRole('button', { name: 'Share', hidden: true })
    expect(screen.getByText('Your device needs one more tap to open its share sheet. Choose where to save them there.')).toBeTruthy()
    expect(button.className).toContain('save-share')
    await act(async () => fireEvent.click(button))
    expect(screen.getByRole('button', { name: 'Share', hidden: true })).toBeTruthy()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Share', hidden: true })))
    expect(share).toHaveBeenCalledTimes(3)
    expect(toasts).toEqual(['Shared 2 items'])
    expect(screen.queryByRole('dialog', { hidden: true })).toBeNull()
  })
})

/** A folder that keeps what is written and fails the files named in `failing`. */
function desktop(failing: Set<string>) {
  const files = new Map<string, number[]>()
  const handle = {
    name: 'Trips',
    removeEntry: async (name: string) => void files.delete(name),
    getFileHandle: async (name: string, options?: { create: boolean }) => {
      if (!files.has(name)) {
        if (!options?.create) throw new DOMException('missing', 'NotFoundError')
        files.set(name, [])
      }
      return {
        move: async (to: string) => {
          files.set(to, files.get(name) ?? [])
          files.delete(name)
        },
        createWritable: async () => new WritableStream<Uint8Array>({ write: (chunk) => void files.get(name)?.push(...chunk) }),
      }
    },
  }
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }))
  vi.stubGlobal('navigator', {})
  vi.stubGlobal('showDirectoryPicker', vi.fn(async () => handle))
  vi.stubGlobal('fetch', vi.fn(async (href: string) => (failing.has(href) ? new Response('{}', { status: 500 }) : new Response(new Uint8Array([1, 2])))))
  return files
}

const docs: SeparateFile[] = [1, 2, 3].map((n) => ({ name: `f${n}.pdf`, href: `/f/${n}`, mime: 'application/pdf', size: 2 }))

describe('useSaveFiles on a computer with the folder picker', () => {
  it('asks first (Choose a Folder, Cancel, ZIP) and picks the folder only from the button', async () => {
    const files = desktop(new Set())
    const zip = vi.fn(async () => undefined)
    show(docs, zip)
    fireEvent.click(screen.getByText('go'))
    expect(await screen.findByRole('heading', { name: 'Save 3 files to a folder', hidden: true })).toBeTruthy()
    expect((window as unknown as { showDirectoryPicker: ReturnType<typeof vi.fn> }).showDirectoryPicker).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Download as ZIP Instead', hidden: true }))
    expect(zip).toHaveBeenCalled()
    expect(files.size).toBe(0)
  })

  it('says why the ZIP instead could not be made', async () => {
    desktop(new Set())
    show(docs, () => Promise.reject(new ApiError(0, 'DOWNLOAD_INCOMPLETE', '')))
    fireEvent.click(screen.getByText('go'))
    fireEvent.click(await screen.findByRole('button', { name: 'Download as ZIP Instead', hidden: true }))
    await waitFor(() => expect(toasts).toContain(en['error.DOWNLOAD_INCOMPLETE']))
  })

  it('has no ZIP button when the page cannot pack the files', async () => {
    desktop(new Set())
    show(docs)
    fireEvent.click(screen.getByText('go'))
    await screen.findByRole('button', { name: 'Choose a Folder…', hidden: true })
    expect(screen.queryByRole('button', { name: 'Download as ZIP Instead', hidden: true })).toBeNull()
  })

  it('saves every file, then says Saved 3 files to the folder', async () => {
    const files = desktop(new Set())
    show(docs)
    fireEvent.click(screen.getByText('go'))
    fireEvent.click(await screen.findByRole('button', { name: 'Choose a Folder…', hidden: true }))
    expect(await screen.findByRole('heading', { name: 'Saved 3 files to “Trips”', hidden: true })).toBeTruthy()
    expect([...files.keys()].sort()).toEqual(['f1.pdf', 'f2.pdf', 'f3.pdf'])
    expect(screen.getAllByText('Saved', { exact: false, ignore: 'h2' }).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: 'Done', hidden: true }))
    expect(screen.queryByRole('dialog', { hidden: true })).toBeNull()
  })

  it('lists failed files with the reason and a Retry each, and Retry Failed runs only those', async () => {
    const failing = new Set(['/f/2', '/f/3'])
    const files = desktop(failing)
    show(docs)
    fireEvent.click(screen.getByText('go'))
    fireEvent.click(await screen.findByRole('button', { name: 'Choose a Folder…', hidden: true }))
    expect(await screen.findByRole('heading', { name: '2 files could not be saved', hidden: true })).toBeTruthy()
    expect(screen.getByText('The other 1 were saved to “Trips”.')).toBeTruthy()
    expect(screen.getAllByText('Connection lost')).toHaveLength(2)
    expect([...files.keys()]).toEqual(['f1.pdf'])

    // One row retried and now works.
    failing.delete('/f/2')
    fireEvent.click(screen.getByRole('button', { name: 'Retry: f2.pdf', hidden: true }))
    expect(await screen.findByRole('heading', { name: '1 file could not be saved', hidden: true })).toBeTruthy()
    failing.delete('/f/3')
    fireEvent.click(screen.getByRole('button', { name: 'Retry Failed', hidden: true }))
    expect(await screen.findByRole('heading', { name: 'Saved 3 files to “Trips”', hidden: true })).toBeTruthy()
    expect([...files.keys()].sort()).toEqual(['f1.pdf', 'f2.pdf', 'f3.pdf'])
  })

  it('shows a Cancel while saving; cancelling closes the panel and leaves no half file', async () => {
    const files = desktop(new Set())
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_href: string, init?: RequestInit) => {
        const body = new ReadableStream<Uint8Array>({
          start(stream) {
            stream.enqueue(new Uint8Array([1]))
            init?.signal?.addEventListener('abort', () => stream.error(new DOMException('x', 'AbortError')))
          },
        })
        return new Response(body)
      }),
    )
    show(docs)
    fireEvent.click(screen.getByText('go'))
    fireEvent.click(await screen.findByRole('button', { name: 'Choose a Folder…', hidden: true }))
    expect(await screen.findByRole('heading', { name: 'Saving to “Trips”', hidden: true })).toBeTruthy()
    expect(screen.getByText('0 of 3 files')).toBeTruthy()
    expect(screen.getByText('Files already saved stay in the folder.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel', hidden: true }))
    await waitFor(() => expect(screen.queryByRole('dialog', { hidden: true })).toBeNull())
    await waitFor(() => expect(files.size).toBe(0))
  })

  it.each([
    ['zh-Hans', '将 3 个文件保存到文件夹', '已将 3 个文件保存到“Trips”'],
    ['zh-Hant', '將 3 個檔案儲存到資料夾', '已將 3 個檔案儲存到「Trips」'],
  ] as const)('reads in %s', async (locale, pick, saved) => {
    desktop(new Set())
    show(docs, undefined, locale)
    fireEvent.click(screen.getByText('go'))
    expect(await screen.findByRole('heading', { name: pick, hidden: true })).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { hidden: true }).find((b) => b.className.includes('primary'))!)
    expect(await screen.findByRole('heading', { name: saved, hidden: true })).toBeTruthy()
  })
})
