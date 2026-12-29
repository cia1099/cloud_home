// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { UpdateStatus } from '../api/update'
import { Providers } from '../update/testHarness'
import { makeHarness, stubDialog, type Harness } from '../update/testSupport'
import type { AdminApi } from '../update/useAdmin'
import { SystemUpdatePage } from './SystemUpdatePage'

const status = (over: Partial<UpdateStatus> = {}): UpdateStatus => ({
  enabled: true,
  phase: 'idle',
  current_version: __APP_VERSION__,
  available: { version: '9.9.9', notes_url: 'https://github.com/cia1099/cloud_home/releases/tag/v9.9.9', size: 1 },
  last_checked_at: '2026-12-20T09:12:00Z',
  last_error: null,
  settings: { mode: 'manual', window: '02:00-04:00', channel: 'stable', check_interval_hours: 6 },
  started_by: null,
  last_installed_by: null,
  last_installed_at: null,
  busy_transfers: 0,
  ...over,
})

type Calls = { url: string; method: string; body: unknown; headers: Record<string, string> }[]
let calls: Calls
beforeEach(() => {
  stubDialog()
  calls = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(init.body as string) : undefined, headers: (init?.headers ?? {}) as Record<string, string> })
      return new Response(JSON.stringify({ data: status() }), { status: 200 })
    }),
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const show = (current: UpdateStatus, locale: 'en' | 'zh-Hans' | 'zh-Hant' = 'en', admin: Partial<AdminApi> = { access: { state: 'locked' } }): Harness => {
  const harness = makeHarness({ admin, update: { status: current } })
  render(
    <Providers harness={harness} locale={locale}>
      <MemoryRouter>
        <SystemUpdatePage />
      </MemoryRouter>
    </Providers>,
  )
  return harness
}

describe('the System Update page, for a member', () => {
  it('shows the version, what is available and the release notes link', () => {
    show(status())
    expect(screen.getByRole('heading', { name: 'System Update', level: 1 })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Cloud Home 9.9.9 is ready to install' })).toBeTruthy()
    expect(screen.getByText(`You have version ${__APP_VERSION__}.`)).toBeTruthy()
    const link = screen.getByRole('link', { name: /Read the Release Notes/ })
    expect(link.getAttribute('href')).toBe('https://github.com/cia1099/cloud_home/releases/tag/v9.9.9')
    expect(link.getAttribute('rel')).toContain('noopener')
  })

  it('installs after one confirmation, with the member session only (no admin password)', async () => {
    show(status())
    fireEvent.click(screen.getByRole('button', { name: 'Install Update' }))
    const dialog = screen.getByRole('alertdialog', { hidden: true })
    expect(within(dialog).getByText('Install 9.9.9 now?', { exact: false })).toBeTruthy()
    expect(calls.filter((c) => c.method === 'POST')).toEqual([])
    fireEvent.click(within(dialog).getByRole('button', { name: 'Install', hidden: true }))
    await waitFor(() => expect(calls.some((c) => c.url === '/api/v1/update/install')).toBe(true))
    const install = calls.find((c) => c.url === '/api/v1/update/install')
    expect(install?.body).toEqual({ force: false })
    expect(install?.headers['X-Admin-Password']).toBeUndefined()
  })

  it('checks for updates when up to date', async () => {
    show(status({ available: null }))
    expect(screen.getByRole('heading', { name: 'Cloud Home is up to date' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Check for Updates' }))
    await waitFor(() => expect(calls.some((c) => c.url === '/api/v1/update/check' && c.method === 'POST')).toBe(true))
  })

  it('shows the settings read-only with an Unlock button, and no controls', () => {
    show(status())
    expect(screen.getByText('Manual')).toBeTruthy()
    expect(screen.getByText('02:00 – 04:00')).toBeTruthy()
    expect(screen.getByText('Ask your administrator to change this.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Unlock…' })).toBeTruthy()
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('turns the settings into controls once unlocked, and saves with the admin password', async () => {
    show(status(), 'en', { access: { state: 'unlocked', password: 'secret' } })
    expect(screen.getByText('Unlocked in this tab')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Automatic' }))
    await waitFor(() => expect(calls.find((c) => c.url === '/api/v1/update/settings')).toMatchObject({ method: 'PUT', body: { mode: 'auto' }, headers: { 'X-Admin-Password': 'secret' } }))
  })

  it('keeps Install disabled while transfers run, and Install Anyway asks for the password first', async () => {
    const requestUnlock = vi.fn(async () => false)
    show(status({ busy_transfers: 3 }), 'en', { access: { state: 'locked' }, requestUnlock })
    expect((screen.getByRole('button', { name: 'Install Update' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(/3 uploads or downloads are in progress/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Install Anyway/ }))
    expect(requestUnlock).toHaveBeenCalledWith('force')
    expect(calls.filter((c) => c.method === 'POST')).toEqual([])
  })

  it.each(['disabled', 'remote'] as const)('tells a member the box refuses (%s) to ask the administrator, with no unlock button', (state) => {
    show(status(), 'en', { access: state === 'remote' ? { state, clientIp: '203.0.113.9' } : { state } })
    expect(screen.getByText('Ask your administrator to change this.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Unlock…' })).toBeNull()
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it.each(['disabled', 'remote'] as const)('does not offer Install Anyway to a refused member (%s), and says to ask the administrator', (state) => {
    const requestUnlock = vi.fn(async () => false)
    show(status({ busy_transfers: 2 }), 'en', { access: state === 'remote' ? { state, clientIp: null } : { state }, requestUnlock })
    expect((screen.getByRole('button', { name: /Install Anyway/ }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getAllByText('Ask your administrator to change this.').length).toBe(2)
    fireEvent.click(screen.getByRole('button', { name: /Install Anyway/ }))
    expect(requestUnlock).not.toHaveBeenCalled()
  })

  it('names who started a running install', () => {
    show(status({ phase: 'downloading', started_by: 'Ming Li' }))
    expect(screen.getByText('Started by Ming Li')).toBeTruthy()
    expect(screen.getByRole('progressbar')).toBeTruthy()
  })

  it('says updates are off for a copy that cannot update itself', () => {
    show(status({ enabled: false }))
    expect(screen.getByRole('heading', { name: 'Updates are turned off' })).toBeTruthy()
    expect(screen.queryByText('Update Settings')).toBeNull()
  })

  it.each([
    ['zh-Hans', '系统更新', '安装更新'],
    ['zh-Hant', '系統更新', '安裝更新'],
  ] as const)('reads in %s', (locale, title, install) => {
    show(status(), locale)
    expect(screen.getByRole('heading', { name: title, level: 1 })).toBeTruthy()
    expect(screen.getByRole('button', { name: install })).toBeTruthy()
  })
})
