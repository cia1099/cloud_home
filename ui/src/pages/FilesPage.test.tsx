// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { I18nContext } from '../i18n/useI18n'
import { SessionContext, type SessionApi } from '../session/useSession'
import { ToastContext } from '../toast/useToast'
import { i18n } from '../update/testSupport'
import { UploadProvider } from '../upload/UploadProvider'
import { FilesPage } from './FilesPage'

vi.mock('../sse/useEventStream', () => ({ useStreamStatus: () => 'open', useStreamEvent: () => undefined }))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const session = { session: { phase: 'authed', user: { id: 'u1', username: 'Mei' } } } as unknown as SessionApi

const failure = (status: number, code: string) => new Response(JSON.stringify({ error: { code, message: 'x' } }), { status })

function Path() {
  return <output data-testid="path">{useLocation().pathname}</output>
}

function open(path: string) {
  return render(
    <I18nContext value={i18n('en')}>
      <SessionContext value={session}>
        <ToastContext value={() => undefined}>
          <MemoryRouter initialEntries={[path]}>
            <UploadProvider>
              <Routes>
                <Route path="/files/:folderId?" element={<FilesPage />} />
              </Routes>
              <Path />
            </UploadProvider>
          </MemoryRouter>
        </ToastContext>
      </SessionContext>
    </I18nContext>,
  )
}

it.each([
  ['was never there', false],
  ['went while its name was known', true],
])('shows "Files" alone and names the window after the heading when the folder %s (SI-18, SI-22)', async (_, known) => {
  const folder = { data: { id: 'gone', name: 'Old folder', file_type: 'folder', parent_id: null } }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      known && url.endsWith('/files/gone') ? new Response(JSON.stringify(folder)) : new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'x' } }), { status: 404 }),
    ),
  )
  document.title = 'Cloud Home'
  open('/files/gone')
  const heading = await screen.findByText('This folder no longer exists')
  await waitFor(() => expect(document.title).toBe(`${heading.textContent} – Cloud Home`))
  await waitFor(() => expect(screen.getByRole('navigation', { name: 'Folder path' }).textContent).toBe('Files'))
})

/** The box as the three ways of adding see it: the parent each new folder and each upload was given. */
function box(folderAnswer: () => Promise<Response>) {
  const answers = { folder: folderAnswer }
  const made: (string | null)[] = []
  const sent: (string | null)[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/folders')) {
        made.push((JSON.parse(String(init?.body)) as { parent_id: string | null }).parent_id)
        return new Response(JSON.stringify({ data: { id: 'new', name: 'Untitled Folder', file_type: 'folder', parent_id: null } }))
      }
      if (url.endsWith('/files')) return new Response(JSON.stringify({ data: { items: [] } }))
      return answers.folder()
    }),
  )
  vi.stubGlobal(
    'XMLHttpRequest',
    class {
      upload = {}
      status = 200
      response = { data: { id: 'file', name: 'a.txt', file_type: 'file', parent_id: null } }
      onload = () => undefined
      open() {}
      setRequestHeader() {}
      abort() {}
      send(form: FormData) {
        sent.push(form.get('parent_id') as string | null)
        queueMicrotask(() => this.onload())
      }
    },
  )
  return { made, sent, answers }
}

const path = () => screen.getByTestId('path').textContent
const file = (relativePath = '') => Object.defineProperty(new File(['x'], 'a.txt'), 'webkitRelativePath', { value: relativePath })

const ways: [string, () => void | Promise<void>][] = [
  ['the upload picker', () => void fireEvent.change(document.querySelector('input[type=file][multiple]')!, { target: { files: [file()] } })],
  [
    'the folder picker',
    () => {
      const inside = file('Trip/a.txt')
      fireEvent.change(document.querySelector('input[type=file]:not([multiple])')!, { target: { files: [inside] } })
    },
  ],
  [
    'a drop',
    () =>
      void fireEvent.drop(document.querySelector('.fpage')!, {
        dataTransfer: { types: ['Files'], items: [{ kind: 'file', webkitGetAsEntry: () => null, getAsFile: () => file() }] },
      }),
  ],
]

const newFolder: [string, () => void][] = [
  ['the New Folder button', () => void fireEvent.click(screen.getByRole('button', { name: 'New Folder' }))],
  ['the N key', () => void fireEvent.keyDown(window, { key: 'n' })],
]

const gone = async () => failure(404, 'NOT_FOUND')

it.each(newFolder)('opens Files and names a new top folder from a folder that is gone, by %s (SI-23)', async (_, start) => {
  const { made } = box(gone)
  open('/files/gone')
  await screen.findByText('This folder no longer exists')
  start()
  const field = await screen.findByDisplayValue('Untitled Folder')
  expect(path()).toBe('/files')
  fireEvent.keyDown(field, { key: 'Enter' })
  await waitFor(() => expect(made).toEqual([null]))
})

it.each(ways)('sends %s on a folder that is gone to the top folder and opens Files (SI-23)', async (name, add) => {
  const { made, sent } = box(gone)
  open('/files/gone')
  await screen.findByText('This folder no longer exists')
  await add()
  await waitFor(() => expect(sent.length).toBe(1))
  expect(path()).toBe('/files')
  // A dropped or picked folder is itself made in the top folder.
  if (name === 'the folder picker') expect(made).toEqual([null])
  else expect(sent).toEqual([null])
})

it.each<[string, () => Promise<Response>]>([
  ['is still loading', () => new Promise<Response>(() => undefined)],
  ['failed with 503', async () => failure(503, 'DRIVE_UNAVAILABLE')],
  ['could not be reached', async () => Promise.reject(new TypeError('Failed to fetch'))],
])('keeps the folder as the destination while it %s', async (name, answer) => {
  const { made, sent, answers } = box(answer)
  open('/files/here')
  if (name === 'failed with 503') await screen.findByText(i18n('en').t('files.error_drive.title'))
  if (name === 'could not be reached') await screen.findByText(i18n('en').t('files.offline.title'))
  // From here on the box answers, so that the queue can compare with what the folder holds.
  answers.folder = async () => new Response(JSON.stringify({ data: { items: [] } }))
  for (const [, add] of ways) await add()
  // The picker and the drop send a file each, the folder picker makes its folder first.
  await waitFor(() => expect([...sent].sort()).toEqual(['here', 'here', 'new']))
  expect(made).toEqual(['here'])
  // New Folder stays with the folder too: the page does not leave it.
  fireEvent.keyDown(window, { key: 'n' })
  expect(path()).toBe('/files/here')
})
