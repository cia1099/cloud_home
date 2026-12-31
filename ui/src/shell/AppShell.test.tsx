// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SessionContext, type SessionApi } from '../session/useSession'
import { i18n } from '../update/testSupport'
import { I18nContext } from '../i18n/useI18n'
import type { Locale } from '../i18n/locale'
import { AppShell } from './AppShell'

vi.mock('../upload/UploadProvider', () => ({ UploadProvider: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('../upload/UploadPanel', () => ({ UploadPanel: () => null }))
vi.mock('../takeout/ImportSheet', () => ({ ImportSheet: () => null }))
vi.mock('../update/UpdateWatcher', () => ({ UpdateWatcher: () => null }))
vi.mock('./ChatUnlinkedNotice', () => ({ ChatUnlinkedNotice: () => null }))
vi.mock('../sse/useEventStream', () => ({ useStreamStatus: () => 'open', useStreamEvent: () => undefined }))

const session = { session: { phase: 'authed', user: { id: 'u1', username: 'Mei' } }, signOut: async () => undefined } as unknown as SessionApi

const status = (available: boolean) => ({
  enabled: true,
  phase: 'idle',
  current_version: '0.4.0',
  available: available ? { version: '0.4.1', notes_url: '', size: 1 } : null,
  last_checked_at: null,
  last_error: null,
  settings: { mode: 'manual', window: '02:00-04:00', channel: 'stable', check_interval_hours: 6 },
  started_by: null,
  last_installed_by: null,
  last_installed_at: null,
  busy_transfers: 0,
})

beforeEach(() => {
  // Administration answers "no administrator password set": the entries must be there anyway, so the page can explain.
  vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.endsWith('/update') ? new Response(JSON.stringify({ data: status(true) })) : new Response(JSON.stringify({ error: { code: 'ADMIN_DISABLED', message: 'off' } }), { status: 404 }))))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const shell = (locale: Locale, path = '/files') =>
  render(
    <I18nContext value={i18n(locale)}>
      <SessionContext value={session}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="*" element={<p>page</p>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </SessionContext>
    </I18nContext>,
  )

describe('the navigation drawer', () => {
  it.each([
    ['en', 'System', 'System Update', 'Administration'],
    ['zh-Hans', '系统', '系统更新', '管理'],
    ['zh-Hant', '系統', '系統更新', '管理'],
  ] as const)('lists System Update and Administration for every member in %s', async (locale, group, update, admin) => {
    shell(locale)
    const side = within(screen.getAllByRole('navigation')[0] as HTMLElement)
    expect(side.getByText(group)).toBeTruthy()
    expect(side.getByRole('link', { name: new RegExp(update) }).getAttribute('href')).toBe('/update')
    expect(side.getByRole('link', { name: admin }).getAttribute('href')).toBe('/admin')
  })

  it('shows one dot on System Update while a version is waiting, with an accessible name', async () => {
    shell('en')
    const side = within(screen.getAllByRole('navigation')[0] as HTMLElement)
    await waitFor(() => expect(side.getByRole('img', { name: 'Update available' })).toBeTruthy())
    expect(side.getByRole('link', { name: /System Update/ }).querySelector('.au-dot')).toBeTruthy()
  })

  it('puts the dot on the Settings tab on a phone, where System Update lives inside Settings', async () => {
    shell('en')
    const tabs = within(screen.getAllByRole('navigation')[1] as HTMLElement)
    await waitFor(() => expect(tabs.getByRole('link', { name: /Settings/ }).querySelector('.au-dot')).toBeTruthy())
    expect(tabs.queryByRole('link', { name: /System Update/ })).toBeNull()
  })

  it('ends the Photos sidebar with System Update and the same dot, and has no Administration there', async () => {
    shell('en', '/photos')
    const side = within(screen.getAllByRole('navigation')[0] as HTMLElement)
    const links = side.getAllByRole('link')
    const update = side.getByRole('link', { name: /System Update/ })
    expect(update.getAttribute('href')).toBe('/update')
    expect(links[links.length - 1]).toBe(update)
    await waitFor(() => expect(update.querySelector('.au-dot')).toBeTruthy())
    expect(side.queryByRole('link', { name: 'Administration' })).toBeNull()
  })
})
