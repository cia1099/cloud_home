// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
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
  render(
    <I18nContext value={i18n('en')}>
      <SessionContext value={session}>
        <ToastContext value={() => undefined}>
          <MemoryRouter initialEntries={['/files/gone']}>
            <UploadProvider>
              <Routes>
                <Route path="/files/:folderId?" element={<FilesPage />} />
              </Routes>
            </UploadProvider>
          </MemoryRouter>
        </ToastContext>
      </SessionContext>
    </I18nContext>,
  )
  const heading = await screen.findByText('This folder no longer exists')
  await waitFor(() => expect(document.title).toBe(`${heading.textContent} – Cloud Home`))
  await waitFor(() => expect(screen.getByRole('navigation', { name: 'Folder path' }).textContent).toBe('Files'))
})
