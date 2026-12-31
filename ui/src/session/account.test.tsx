// @vitest-environment happy-dom
// SI-17: the last screen belongs to the account. The real session, guard, shell and sign-in page against a made-up box.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api, setApiAccount } from '../api/client'
import { SignInPage } from '../auth/SignInPage'
import { I18nProvider } from '../i18n/I18nProvider'
import { AppShell } from '../shell/AppShell'
import { claimDevice } from '../shell/mode'
import { RequireAuth } from '../shell/RequireAuth'
import { SessionProvider } from './SessionProvider'

vi.mock('../upload/UploadProvider', () => ({ UploadProvider: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('../upload/UploadPanel', () => ({ UploadPanel: () => null }))
vi.mock('../takeout/ImportSheet', () => ({ ImportSheet: () => null }))
vi.mock('../update/UpdateWatcher', () => ({ UpdateWatcher: () => null }))
vi.mock('../shell/ChatUnlinkedNotice', () => ({ ChatUnlinkedNotice: () => null }))
vi.mock('../sse/EventStreamProvider', () => ({ EventStreamProvider: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('../sse/useEventStream', () => ({ useStreamStatus: () => 'open', useStreamEvent: () => undefined }))

/** The account the browser's cookie is for, and what the box answers to everything from now on. */
let cookie: string | null = null
let refusal: { status: number; code: string } | null = null
const fail = (status: number, code: string) => new Response(JSON.stringify({ error: { code, message: code } }), { status })
const answer = (data: unknown) => new Response(JSON.stringify({ data }))
const replace = vi.fn()
/** What happens between the box ending the session and its answer to Sign Out. */
let duringLogout: (() => Promise<unknown>) | null = null

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  cookie = null
  refusal = null
  duringLogout = null
  vi.spyOn(window.location, 'replace').mockImplementation(replace)
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/auth/login')) {
        cookie = (JSON.parse(String(init?.body)) as { identifier: string }).identifier
        refusal = null
        return answer({ user: { id: cookie, username: cookie } })
      }
      if (url.endsWith('/auth/logout')) {
        cookie = null
        await duringLogout?.()
        return answer(null)
      }
      if (refusal) return fail(refusal.status, refusal.code)
      if (url.endsWith('/auth/me')) return cookie ? answer({ id: cookie, username: cookie }) : fail(401, 'UNAUTHORIZED')
      if (url.endsWith('/health')) return new Response(JSON.stringify({ needs_first_account: false }))
      return fail(404, 'NOT_FOUND')
    }),
  )
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  replace.mockClear()
})

const Where = () => <p data-testid="where">{useLocation().pathname}</p>

/** A page load at `path`. */
function load(path: string) {
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[path]}>
        <SessionProvider>
          <Routes>
            <Route path="/signin" element={<SignInPage />} />
            <Route element={<RequireAuth />}>
              <Route element={<AppShell />}>
                <Route path="*" element={<Where />} />
              </Route>
            </Route>
          </Routes>
        </SessionProvider>
      </MemoryRouter>
    </I18nProvider>,
  )
}

async function signIn(who: string) {
  fireEvent.change(await screen.findByLabelText(/phone/i), { target: { value: who } })
  fireEvent.change(document.querySelector('input[type=password]') as HTMLInputElement, { target: { value: 'secret' } })
  fireEvent.submit(document.querySelector('form') as HTMLFormElement)
  await screen.findByTestId('where')
  return screen.getByTestId('where').textContent
}

async function signOut() {
  fireEvent.click(within(screen.getAllByRole('navigation')[0] as HTMLElement).getByRole('button', { name: 'Sign Out' }))
  await screen.findByLabelText(/phone/i)
}

/** Account `a` is in one of its folders. */
async function inFolderOfA() {
  cookie = 'a'
  load('/files/folder-of-a')
  await waitFor(() => expect(localStorage.getItem('ch.last.drive')).toBe('/files/folder-of-a'))
}

const expire = async () => {
  refusal = { status: 401, code: 'UNAUTHORIZED' }
  await act(async () => void (await api('/files').catch(() => undefined)))
  await screen.findByText('Please sign in again')
}

it('after Sign Out, another account starts at Files and nothing of the one before is kept', async () => {
  await inFolderOfA()
  await signOut()
  expect(await signIn('b')).toBe('/files')
  expect(JSON.stringify(Object.entries(localStorage))).not.toContain('folder-of-a')
})

it('Sign Out forgets the last screen: the same account starts at Files, without a notice', async () => {
  await inFolderOfA()
  await signOut()
  expect(screen.queryByText('Please sign in again')).toBeNull()
  expect(await signIn('a')).toBe('/files')
})

it('a request refused while Sign Out is under way does not keep the page', async () => {
  await inFolderOfA()
  duringLogout = async () => {
    refusal = { status: 401, code: 'UNAUTHORIZED' }
    await api('/files').catch(() => undefined)
    // Time for a redirect to happen before the box answers Sign Out.
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  await signOut()
  expect(await signIn('a')).toBe('/files')
})

it('after an expired session, the same account returns to the page and another one does not', async () => {
  await inFolderOfA()
  await expire()
  expect(await signIn('a')).toBe('/files/folder-of-a')
  await expire()
  expect(await signIn('b')).toBe('/files')
})

it('after a page load without a session, the page is left to the account that was there last', async () => {
  await inFolderOfA()
  cleanup()
  cookie = null
  load('/files/folder-of-a')
  expect(await signIn('b')).toBe('/files')
})

it('a page asked for on a new device is where signing in leads', async () => {
  load('/files/asked-for')
  expect(await signIn('b')).toBe('/files/asked-for')
})

it('after ACCOUNT_CHANGED, the account now there starts at Files', async () => {
  await inFolderOfA()
  // `b` signed in from a second tab; this one learns it with its next request.
  claimDevice('b')
  refusal = { status: 409, code: 'ACCOUNT_CHANGED' }
  await act(async () => void (await api('/files').catch(() => undefined)))
  expect(replace).toHaveBeenCalledWith('/signin')
  cleanup()
  // The reload starts the client afresh, and the new page is let in as the account the browser has.
  refusal = null
  setApiAccount('a')
  setApiAccount(null)
  load('/signin')
  await screen.findByText(/signed in to another account/)
  // The notice is read with the field that has the cursor (SI-19).
  const field = screen.getByLabelText(/phone/i)
  expect(document.getElementById(field.getAttribute('aria-describedby') ?? '')?.textContent).toMatch(/another account/)
  expect(await signIn('b')).toBe('/files')
})
