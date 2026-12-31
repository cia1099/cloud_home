// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useEffect } from 'react'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FileItem } from '../api/files'
import type { FolderListing, ReceivedShare } from '../api/shares'
import { I18nProvider } from '../i18n/I18nProvider'
import { en } from '../i18n/messages/en'
import { PublicSharePage } from '../pages/PublicSharePage'
import { ReceivedFolderPage } from '../pages/ReceivedFolderPage'
import { SharedPage } from '../pages/SharedPage'
import { SessionContext, type Session } from '../session/useSession'
import { StreamContext, type Listener } from '../sse/useEventStream'
import { ToastProvider } from '../toast/ToastProvider'
import { ShareDialog } from './ShareDialog'

// The viewers need a real browser; here they only have to get the right source.
vi.mock('../player/Player', () => ({ Player: ({ kind, src }: { kind: string; src: string }) => <div data-testid="player" data-kind={kind} data-src={src} /> }))
vi.mock('../preview/LazyPdfViewer', () => ({ LazyPdfViewer: ({ src }: { src: string }) => <div data-testid="pdf" data-src={src} /> }))
vi.mock('../preview/markdown/LazyMarkdownDocument', () => ({ LazyMarkdownDocument: ({ src }: { src: string }) => <div data-testid="md" data-src={src} /> }))
const saved = vi.fn()
vi.mock('../files/useSaveFiles', () => ({ useSaveFiles: () => ({ start: saved, panel: null }) }))

const item = (id: string, name: string, file_type: 'file' | 'folder' = 'file', mime_type: string | null = null): FileItem => ({
  id, name, file_type, mime_type, size_bytes: file_type === 'folder' ? 0 : 2_000_000, parent_id: 'root', color: null, created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z',
})

const PHOTOS = [item('b10', 'IMG_10.jpg', 'file', 'image/jpeg'), item('b2', 'IMG_2.jpg', 'file', 'image/jpeg')]
const ROOT_ITEMS = [...PHOTOS, item('v', 'walk.mp4', 'file', 'video/mp4'), item('p', 'plan.pdf', 'file', 'application/pdf'), item('m', 'notes.md', 'file', 'text/markdown'), item('z', 'raw.zip', 'file', 'application/zip'), item('d1', 'Day 1', 'folder')]
const CRUMB = { id: 'root', name: 'Kyoto' }

/** The box: listings by folder id (`''` is the shared folder), a status to answer instead, and what a `HEAD` says. */
let folders: Record<string, FolderListing | number>
let heads: Record<string, number>
let received: ReceivedShare[]
let calls: string[]
let clicked: string[]
let listeners: Listener[]

const listing = (items: FileItem[], path = [CRUMB], file_count = items.filter((i) => i.file_type === 'file').length): FolderListing => ({ items, path, file_count, total_bytes: file_count * 2_000_000 })

const reply = (status: number, data: unknown) => new Response(data === null ? null : JSON.stringify(status < 300 ? { data } : { error: { code: status === 410 ? 'GONE' : 'NOT_FOUND', message: 'x' } }), { status })

beforeEach(() => {
  folders = { '': listing(ROOT_ITEMS), d1: listing([item('k', 'Kiyomizu.jpg', 'file', 'image/jpeg')], [CRUMB, { id: 'd1', name: 'Day 1' }]) }
  heads = {}
  received = [{ id: 's1', file_id: 'root', name: 'Kyoto', file_type: 'folder', mime_type: null, size_bytes: 0, child_count: 7, color: null, owner: { id: 'u', display_name: 'Ming' }, created_at: '2026-12-01T10:00:00Z', expires_at: null, seen_at: null }]
  calls = []
  clicked = []
  listeners = []
  localStorage.clear()
  localStorage.setItem('lang', 'en')
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    calls.push(`${method} ${input}`)
    const url = new URL(input, 'http://box')
    const path = url.pathname.replace('/api/v1', '')
    if (method === 'HEAD') return reply(heads[path] ?? 200, null)
    if (path === '/public/shares/tok') {
      const root = folders['']
      return typeof root === 'number' ? reply(root, {}) : reply(200, { file_id: 'root', name: 'Kyoto', file_type: 'folder', size_bytes: 0, mime_type: null, shared_by: 'Mei' })
    }
    if (path === '/public/shares/tok/files' || path === '/shares/received/s1/files') {
      const found = folders[url.searchParams.get('parent_id') ?? ''] ?? 404
      return typeof found === 'number' ? reply(found, {}) : reply(200, found)
    }
    if (path === '/shares/received') return reply(200, { items: received })
    if (path === '/shares') return reply(200, { items: [] })
    if (path === '/users/directory') return reply(200, { items: [] })
    if (path === '/shares/s1/seen') return reply(200, {})
    return reply(404, {})
  }))
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(800)
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    if (this.hasAttribute('download')) clicked.push(this.getAttribute('href') ?? '')
    else this.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  saved.mockClear()
})

let go: (to: number) => void
let at: string
function Probe() {
  const navigate = useNavigate()
  const location = useLocation()
  useEffect(() => {
    go = (n) => void navigate(n)
    at = location.pathname + location.search
  })
  return null
}

const session: Session = { phase: 'anon', expired: false, firstAccount: false }
const stream = {
  status: 'open' as const,
  subscribe: (_: string, listener: Listener) => {
    listeners.push(listener)
    return () => undefined
  },
}

function show(url: string) {
  return render(
    <I18nProvider>
      <SessionContext value={{ session } as never}>
        <StreamContext value={stream}>
          <ToastProvider>
            <MemoryRouter initialEntries={[url]}>
              <Probe />
              <Routes>
                <Route path="/s/:token/:folderId?" element={<PublicSharePage />} />
                <Route path="/shared" element={<SharedPage />} />
                <Route path="/shared/with/:shareId/:folderId?" element={<ReceivedFolderPage />} />
              </Routes>
            </MemoryRouter>
          </ToastProvider>
        </StreamContext>
      </SessionContext>
    </I18nProvider>,
  )
}

const names = () => screen.getAllByRole('listitem').map((row) => row.querySelector('[data-focus]')?.getAttribute('title'))
const row = (name: string) => screen.getByTitle(name)
const loaded = () => screen.findByTitle('Day 1')
const heading = () => screen.getByRole('heading', { level: 1 })
/** Answers the format question: ZIP is preset. */
async function pick(format: 'ZIP' | 'tar.gz' = 'ZIP') {
  const dialog = await screen.findByRole('dialog', { name: 'Download' })
  fireEvent.click(within(dialog).getByRole('radio', { name: new RegExp(`^${format.replace('.', '\\.')}`) }))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Download' }))
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Download' })).toBeNull())
}

describe('a public folder link', () => {
  it('lists folders first in natural order, with who, count and size, using public addresses only', async () => {
    show('/s/tok')
    await loaded()
    expect(names()).toEqual(['Day 1', 'IMG_2.jpg', 'IMG_10.jpg', 'notes.md', 'plan.pdf', 'raw.zip', 'walk.mp4'])
    expect(heading().textContent).toBe('Kyoto')
    expect(document.querySelector('.sf-title p')?.textContent).toBe('Shared by Mei · 6 files · 12\u00a0MB')
    expect(screen.getByRole('button', { name: 'Download All, Kyoto, 12\u00a0MB' })).toBeTruthy()
    expect(document.title).toBe('Kyoto – Cloud Home')
    expect(calls.every((call) => call.startsWith('GET /api/v1/public/'))).toBe(true)
    expect(screen.queryByRole('navigation')).toBeNull()
    expect(document.activeElement).toBe(document.body)
  })

  it('enters a subfolder, goes back to the opened row, and follows the breadcrumb', async () => {
    show('/s/tok')
    fireEvent.click(await loaded())
    await screen.findByTitle('Kiyomizu.jpg')
    expect(at).toBe('/s/tok/d1')
    await waitFor(() => expect(document.activeElement).toBe(heading()))
    expect(heading().textContent).toBe('Day 1')
    expect(screen.getByRole('button', { name: /^Download This Folder, Day 1/ })).toBeTruthy()
    const crumbs = screen.getByRole('navigation', { name: 'Folder path' })
    expect(within(crumbs).getByRole('link', { name: 'Back to “Kyoto”' }).getAttribute('href')).toBe('/s/tok')
    act(() => go(-1))
    await waitFor(() => expect(document.activeElement).toBe(row('Day 1')))
    fireEvent.click(row('Day 1'))
    fireEvent.click(await within(await screen.findByRole('navigation')).findByTitle('Kyoto'))
    await loaded()
    expect(at).toBe('/s/tok')
  })

  it('previews an image with previous, next and the strip of small pictures; Back closes it and focuses the row', async () => {
    show('/s/tok')
    await loaded()
    fireEvent.click(row('IMG_2.jpg'))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('img').getAttribute('src')).toBe('/api/v1/public/shares/tok/files/b2/download')
    const pictures = [...dialog.querySelectorAll('.pv-strip img')]
    expect(pictures.map((img) => img.getAttribute('src'))).toEqual(['b2', 'b10'].map((id) => `/api/v1/public/shares/tok/files/${id}/thumbnail?size=128`))
    expect(pictures.every((img) => img.getAttribute('loading') === 'lazy')).toBe(true)
    // One the box will not give shows the file glyph, not a broken picture; its button still works.
    fireEvent.error(pictures[1])
    expect(dialog.querySelectorAll('.pv-strip img')).toHaveLength(1)
    expect(within(dialog).getByRole('button', { name: 'IMG_10.jpg' }).querySelector('.fileglyph.kind-image')).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(at).toBe('/s/tok?preview=b10'))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Previous' }))
    await waitFor(() => expect(at).toBe('/s/tok?preview=b2'))
    act(() => go(-1))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(row('IMG_2.jpg')))
  })

  it.each([
    ['walk.mp4', 'player', 'v'],
    ['plan.pdf', 'pdf', 'p'],
    ['notes.md', 'md', 'm'],
  ])('opens %s in its viewer', async (name, viewer, id) => {
    show('/s/tok')
    await loaded()
    fireEvent.click(row(name))
    expect((await screen.findByTestId(viewer)).getAttribute('data-src')).toBe(`/api/v1/public/shares/tok/files/${id}/download`)
  })

  it('asks with HEAD before every download: a file, a folder, the preview button, everything', async () => {
    show('/s/tok')
    await loaded()
    const file = (id: string) => `/api/v1/public/shares/tok/files/${id}/download`
    fireEvent.click(screen.getByRole('button', { name: 'Download: plan.pdf' }))
    await waitFor(() => expect(clicked).toEqual([file('p')]))
    expect(calls).toContain(`HEAD ${file('p')}`)
    expect(screen.getByText('Downloading “plan.pdf”…')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Download folder “Day 1”' }))
    expect(clicked).toHaveLength(1)
    await pick('tar.gz')
    await waitFor(() => expect(clicked.at(-1)).toBe(`${file('d1')}?format=tar.gz`))
    expect(calls).toContain(`HEAD ${file('d1')}?format=tar.gz`)
    expect(screen.getByText('Your tar.gz download has started.')).toBeTruthy()
    // A file without a preview downloads on open.
    fireEvent.click(row('raw.zip'))
    await waitFor(() => expect(clicked.at(-1)).toBe(file('z')))
    fireEvent.click(row('walk.mp4'))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('link', { name: 'Download' }))
    await waitFor(() => expect(clicked.at(-1)).toBe(file('v')))
    expect(clicked).toHaveLength(4)
    act(() => go(-1))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: /^Download All/ }))
    await pick()
    expect(screen.getByRole('button', { name: 'Preparing…' }).hasAttribute('disabled')).toBe(true)
    await waitFor(() => expect(clicked.at(-1)).toBe(`${file('root')}?format=zip`))
  })

  it('shows the busy notice on 429, without downloading, until it is closed', async () => {
    heads['/public/shares/tok/files/root/download'] = 429
    show('/s/tok')
    await loaded()
    fireEvent.click(screen.getByRole('button', { name: /^Download All/ }))
    await pick()
    expect((await screen.findByRole('alert')).textContent).toContain('busy preparing other downloads')
    expect(clicked).toEqual([])
    expect(screen.getByRole('button', { name: /^Download All/ }).hasAttribute('disabled')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('says so when a folder row has nothing to download', async () => {
    heads['/public/shares/tok/files/d1/download'] = 400
    show('/s/tok')
    await loaded()
    fireEvent.click(screen.getByRole('button', { name: 'Download folder “Day 1”' }))
    await pick()
    expect(await screen.findByText('No files')).toBeTruthy()
    expect(clicked).toEqual([])
  })

  it('asks nothing and starts nothing when the format question is cancelled', async () => {
    show('/s/tok')
    await loaded()
    fireEvent.click(screen.getByRole('button', { name: /^Download All/ }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(calls.some((call) => call.startsWith('HEAD'))).toBe(false)
    expect(clicked).toEqual([])
  })

  it('shows an empty folder with the button off', async () => {
    folders[''] = listing([])
    show('/s/tok')
    expect(await screen.findByText('Nothing here yet')).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Download All/ }).hasAttribute('disabled')).toBe(true)
    expect(document.querySelector('.sf-title p')?.textContent).toBe('Shared by Mei · No files')
  })

  it('keeps the title and offers Try Again when a subfolder cannot be loaded', async () => {
    folders.d1 = 500
    show('/s/tok')
    fireEvent.click(await loaded())
    const retry = await screen.findByRole('button', { name: 'Try Again' })
    expect(heading().textContent).toBe('Day 1')
    folders.d1 = listing([item('k', 'Kiyomizu.jpg')], [CRUMB, { id: 'd1', name: 'Day 1' }])
    fireEvent.click(retry)
    expect(await screen.findByTitle('Kiyomizu.jpg')).toBeTruthy()
  })

  it.each([404, 410])('shows the gone page on arrival (%i)', async (status) => {
    folders[''] = status
    show('/s/tok')
    expect(await screen.findByRole('heading', { name: 'This link isn’t available' })).toBeTruthy()
  })

  it('becomes the gone page while browsing, closing an open preview', async () => {
    show('/s/tok')
    await loaded()
    fireEvent.click(row('walk.mp4'))
    await screen.findByTestId('player')
    folders[''] = 410
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    const gone = await screen.findByRole('heading', { name: 'This link isn’t available' })
    expect(screen.queryByTestId('player')).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(gone))
  })

  it('says a subfolder is gone while the share still works', async () => {
    show('/s/tok/nope')
    expect(await screen.findByRole('heading', { name: 'This folder isn’t here anymore' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Go to “Kyoto”' }).getAttribute('href')).toBe('/s/tok')
  })

  it('reloads and says so when a file has gone', async () => {
    show('/s/tok')
    await loaded()
    heads['/public/shares/tok/files/b2/download'] = 404
    folders[''] = listing(ROOT_ITEMS.filter((i) => i.id !== 'b2'))
    fireEvent.click(row('IMG_2.jpg'))
    expect(await screen.findByText(/That item is no longer in this folder/)).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByTitle('IMG_2.jpg')).toBeNull()
  })

  it('moves between names with the arrow keys, Home and End', async () => {
    show('/s/tok')
    await loaded()
    row('Day 1').focus()
    fireEvent.keyDown(row('Day 1'), { key: 'ArrowDown' })
    await waitFor(() => expect(document.activeElement).toBe(row('IMG_2.jpg')))
    fireEvent.keyDown(document.activeElement as Element, { key: 'End' })
    await waitFor(() => expect(document.activeElement).toBe(row('walk.mp4')))
  })

  it('renders only the rows in view of a long folder', async () => {
    folders[''] = listing([item('d1', 'Day 1', 'folder'), ...Array.from({ length: 1200 }, (_, i) => item(`i${i}`, `IMG_${i}.jpg`))])
    show('/s/tok')
    await loaded()
    expect(screen.getAllByRole('listitem').length).toBeLessThan(40)
    expect(screen.getAllByRole('listitem')[0].getAttribute('aria-setsize')).toBe('1201')
  })

  it.each([
    ['zh-Hans', 'Mei 分享的文件夹 · 6 个文件', '全部下载'],
    ['zh-Hant', 'Mei 分享的資料夾 · 6 個檔案', '全部下載'],
  ])('reads in %s', async (locale, who, button) => {
    localStorage.setItem('lang', locale)
    show('/s/tok')
    await loaded()
    expect(document.querySelector('.sf-title p')?.textContent).toContain(who)
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${button}`) }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getAllByRole('radio')).toHaveLength(2)
    expect(dialog.textContent).toContain('tar.gz')
  })
})

describe('a folder shared with you', () => {
  it('shows inside the app, marks it seen, has thumbnails and downloads by the received addresses', async () => {
    show('/shared/with/s1')
    await loaded()
    expect(document.querySelector('.sf-title p')?.textContent).toContain('From Ming')
    await waitFor(() => expect(calls).toContain('POST /api/v1/shares/s1/seen'))
    expect(within(screen.getByRole('navigation')).getAllByRole('link', { name: 'Shared with You' })[0].getAttribute('href')).toBe('/shared?tab=with')
    fireEvent.click(row('IMG_2.jpg'))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('img', { name: 'IMG_2.jpg' }).getAttribute('src')).toBe('/api/v1/shares/received/s1/files/b2/raw')
    expect(dialog.querySelector('.pv-strip img')?.getAttribute('src')).toBe('/api/v1/shares/received/s1/files/b2/thumbnail?size=256')
  })

  it('asks for the format of Download All too', async () => {
    show('/shared/with/s1')
    await loaded()
    fireEvent.click(screen.getByRole('button', { name: /^Download All/ }))
    await pick('tar.gz')
    await waitFor(() => expect(clicked).toEqual(['/api/v1/shares/received/s1/files/root/download?format=tar.gz']))
  })

  it('ends when share.revoked says the share has stopped', async () => {
    show('/shared/with/s1')
    await loaded()
    folders[''] = 404
    act(() => listeners.forEach((listener) => listener({})))
    expect(await screen.findByRole('heading', { name: 'This is no longer shared with you' })).toBeTruthy()
  })

  it('is ended for a share that is not in the list', async () => {
    show('/shared/with/other')
    expect(await screen.findByRole('heading', { name: 'This is no longer shared with you' })).toBeTruthy()
  })
})

describe('the Shared with You list', () => {
  it('opens a folder by its name or a double-click and downloads it in the chosen format', async () => {
    show('/shared?tab=with')
    const link = await screen.findByRole('link', { name: 'Kyoto' })
    expect(link.getAttribute('href')).toBe('/shared/with/s1')
    fireEvent.click(screen.getByRole('button', { name: 'Download folder “Kyoto”' }))
    await pick('tar.gz')
    await waitFor(() => expect(clicked).toEqual(['/api/v1/shares/received/s1/files/root/download?format=tar.gz']))
    fireEvent.doubleClick(screen.getByRole('option'))
    await loaded()
    expect(at).toBe('/shared/with/s1')
  })

  const fileShare = (id: string, name: string) => ({ ...received[0], id, file_id: `f-${id}`, name, file_type: 'file' as const, mime_type: 'image/jpeg', size_bytes: 5 })
  async function downloadAllPicked() {
    show('/shared?tab=with')
    await screen.findByText('cat.jpg')
    fireEvent.keyDown(window, { key: 'a', ctrlKey: true })
    fireEvent.click(await screen.findByRole('button', { name: 'Download' }))
  }

  it.each([
    ['ZIP', 'zip', 'application/zip'],
    ['tar.gz', 'tar.gz', 'application/gzip'],
  ] as const)('asks once for the folders of a selection (%s): an archive each, next to the files', async (label, format, mime) => {
    received = [...received, { ...received[0], id: 's4', file_id: 'f4', name: 'Nara' }, fileShare('s2', 'cat.jpg')]
    await downloadAllPicked()
    expect((await screen.findByRole('dialog')).textContent).toContain('Each folder is saved as its own archive.')
    expect(saved).not.toHaveBeenCalled()
    await pick(label)
    const url = (id: string, file: string) => `/api/v1/shares/received/${id}/files/${file}/download`
    expect(saved).toHaveBeenCalledExactlyOnceWith([
      { name: `Kyoto.${format}`, href: `${url('s1', 'root')}?format=${format}`, mime },
      { name: `Nara.${format}`, href: `${url('s4', 'f4')}?format=${format}`, mime },
      { name: 'cat.jpg', href: url('s2', 'f-s2'), mime: 'image/jpeg', size: 5 },
    ])
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('asks nothing when only files are selected', async () => {
    received = [fileShare('s2', 'cat.jpg'), fileShare('s3', 'dog.jpg')]
    await downloadAllPicked()
    await waitFor(() => expect(saved).toHaveBeenCalled())
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  /** A folder, a file and another file, all selected, then Download. */
  async function downloadThree(locale = 'en', button = 'Download') {
    localStorage.setItem('lang', locale)
    const file = { ...received[0], file_type: 'file' as const, mime_type: 'text/plain', size_bytes: 5 }
    received = [...received, { ...file, id: 's2', file_id: 'f2', name: 'old.txt' }, { ...file, id: 's3', file_id: 'f3', name: 'new.txt' }]
    show('/shared?tab=with')
    await screen.findByRole('link', { name: 'Kyoto' })
    fireEvent.keyDown(window, { key: 'a', ctrlKey: true })
    fireEvent.click(await screen.findByRole('button', { name: button }))
  }

  const lists = () => calls.filter((call) => call === 'GET /api/v1/shares/received').length

  it.each([
    ['en', 'Download', 'Not downloaded', 'Kyoto: No files', 'old.txt: This is no longer shared with you'],
    ['zh-Hans', '下载', '未下载', 'Kyoto：没有文件', null],
    ['zh-Hant', '下載', '未下載', 'Kyoto：沒有檔案', null],
  ])('saves only what the box accepts and says what was left out (%s)', async (locale, button, heading, empty, gone) => {
    heads = { '/shares/received/s1/files/root/download': 400, '/shares/received/s2/files/f2/download': 404 }
    await downloadThree(locale, button)
    const notice = await screen.findByRole('alert')
    expect(notice.textContent).toContain(heading)
    const lines = within(notice).getAllByRole('listitem').map((line) => line.textContent)
    expect(lines[0]).toBe(empty)
    if (gone) expect(lines[1]).toBe(gone)
    expect(saved).toHaveBeenCalledWith([{ name: 'new.txt', href: '/api/v1/shares/received/s3/files/f3/download', mime: 'text/plain', size: 5 }])
    await waitFor(() => expect(lists()).toBeGreaterThan(1))
    fireEvent.click(within(notice).getByRole('button'))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('starts nothing when nothing is accepted', async () => {
    heads = { '/shares/received/s1/files/root/download': 400, '/shares/received/s2/files/f2/download': 400, '/shares/received/s3/files/f3/download': 410 }
    await downloadThree()
    expect(within(await screen.findByRole('alert')).getAllByRole('listitem')).toHaveLength(3)
    expect(saved).not.toHaveBeenCalled()
    expect(clicked).toEqual([])
  })

  it('shows the error and starts nothing when the check cannot be made', async () => {
    heads = { '/shares/received/s2/files/f2/download': 503 }
    await downloadThree()
    await screen.findByText(en['error.DRIVE_UNAVAILABLE'])
    expect(saved).not.toHaveBeenCalled()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('the Share dialog', () => {
  const dialog = (file_type: 'file' | 'folder') =>
    render(
      <I18nProvider>
        <ToastProvider>
          <ShareDialog item={item('x', 'Kyoto', file_type)} onClose={() => undefined} />
        </ToastProvider>
      </I18nProvider>,
    )

  it('tells that later files are included, for a folder only, and has no download switch', () => {
    dialog('folder')
    expect(screen.getByText('Files you add to this folder later are included automatically.')).toBeTruthy()
    expect(screen.queryByRole('switch')).toBeNull()
    cleanup()
    dialog('file')
    expect(screen.queryByText(/added to this folder|included automatically/)).toBeNull()
  })
})
