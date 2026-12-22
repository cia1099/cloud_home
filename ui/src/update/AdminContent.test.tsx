// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminAccount, AdminOverview } from '../api/admin'
import { AdminContent } from './AdminContent'
import { Providers } from './testHarness'
import { makeHarness, stubDialog } from './testSupport'

const GB = 1e9
const account = (over: Partial<AdminAccount> & Pick<AdminAccount, 'id' | 'username'>): AdminAccount => ({
  is_active: true,
  deleted_at: null,
  created_at: '2026-12-01T10:00:00Z',
  approval_status: 'approved',
  approval_decided_at: null,
  chat_linked: false,
  chat_unreachable: false,
  bytes_files: 0,
  bytes_trash: 0,
  file_count: 0,
  trash_file_count: 0,
  trash_expires_at: null,
  identities: [{ provider: 'email', identifier: `${over.username.toLowerCase()}@example.com` }],
  ...over,
})

const overview = (): AdminOverview => ({
  drive_total_bytes: 2000 * GB,
  drive_free_bytes: 1120 * GB,
  items: [
    account({ id: 'u1', username: 'Mei', bytes_files: 100 * GB, bytes_trash: 10 * GB, file_count: 48210 }),
    account({ id: 'u2', username: 'Ming', bytes_files: 300 * GB, bytes_trash: 18 * GB, file_count: 9000, trash_file_count: 1234, chat_linked: true }),
    account({ id: 'u3', username: 'Waiting', approval_status: 'pending' }),
    account({ id: 'u4', username: 'Gone', deleted_at: '2026-12-18T00:00:00Z', bytes_trash: 4 * GB, trash_expires_at: '2026-12-25T00:00:00Z' }),
    account({ id: 'u5', username: 'Nope', approval_status: 'rejected', approval_decided_at: '2026-12-14T00:00:00Z' }),
  ],
})

const posts = (fetchMock: ReturnType<typeof vi.fn>) =>
  fetchMock.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === 'POST').map(([url, init]) => ({ url: url as string, body: JSON.parse((init as RequestInit).body as string) as unknown, headers: (init as RequestInit).headers as Record<string, string> }))

let fetchMock: ReturnType<typeof vi.fn>
beforeEach(() => {
  stubDialog()
  localStorage.clear()
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const body = init?.method === 'POST' ? { data: {} } : url.endsWith('/admin/registration') ? { data: { mode: 'approval' } } : url.endsWith('/admin/chat') ? { data: { provider: 'none', connected: false, state: 'off', state_since: null, admins: [] } } : { data: overview() }
    return new Response(JSON.stringify(body), { status: 200 })
  })
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const open = async (locale: 'en' | 'zh-Hans' | 'zh-Hant' = 'en') => {
  const harness = makeHarness()
  render(
    <Providers harness={harness} locale={locale}>
      <AdminContent password="pw" />
    </Providers>,
  )
  await screen.findByText('Mei')
  return harness
}

describe('storage overview', () => {
  it('shows drive free space, one figure per kind, and a bar that lists them', async () => {
    await open()
    expect(screen.getByText('1.1 TB free')).toBeTruthy()
    expect(screen.getByText('of 2 TB')).toBeTruthy()
    const legend = within(document.querySelector('.au-leg') as HTMLElement)
    // files 400 GB, Trash 32 GB, other = 2000 - 1120 - 400 - 32 (members' Trash, the deleted one's included) = 448 GB
    expect(legend.getByText('400 GB')).toBeTruthy()
    expect(legend.getByText('32 GB')).toBeTruthy()
    expect(legend.getByText('448 GB')).toBeTruthy()
    expect(legend.getByText('1.1 TB')).toBeTruthy()
    const bar = screen.getAllByRole('img').find((el) => el.getAttribute('aria-label')?.startsWith('Files'))
    expect(bar?.getAttribute('aria-label')).toContain('Other on the drive 448 GB')
  })

  it('warns when less than 10% of the drive is free', async () => {
    const base = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) =>
      url.endsWith('/admin/users') ? new Response(JSON.stringify({ data: { ...overview(), drive_free_bytes: 100 * GB } }), { status: 200 }) : base(url, init),
    )
    await open()
    expect(screen.getByText('Less than 10% of the drive is free.')).toBeTruthy()
  })

  it('lists members by storage used, biggest first, and sorts by name on request', async () => {
    await open()
    const names = () => screen.getAllByRole('listitem').map((li) => li.querySelector('.trunc')?.textContent)
    expect(names().slice(0, 3)).toEqual(['Waiting', 'Ming', 'Mei'])
    fireEvent.click(screen.getByRole('button', { name: /Sort by: Storage Used/ }))
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Name' }))
    expect(names().slice(0, 3)).toEqual(['Waiting', 'Mei', 'Ming'])
    expect(localStorage.getItem('ch.admin.sort')).toBe('name')
  })

  it('groups people by what needs doing and marks status with words', async () => {
    await open()
    expect(screen.getByRole('heading', { name: 'Waiting for Approval · 1' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Members · 2' })).toBeTruthy()
    expect(screen.getByText('Rejected and Deleted · 2')).toBeTruthy()
    expect(screen.getByText('Deleted')).toBeTruthy()
    expect(screen.getByText('Rejected')).toBeTruthy()
    expect(screen.getByText('You')).toBeTruthy()
    expect(screen.getByText('Deleted Dec 18. Files are kept until Dec 25.')).toBeTruthy()
  })
})

describe('unreachable chats', () => {
  it('marks a member whose chat the box cannot reach, and only that member', async () => {
    const base = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (!url.endsWith('/admin/users')) return base(url, init)
      const data = overview()
      data.items[1] = { ...data.items[1]!, chat_unreachable: true }
      return new Response(JSON.stringify({ data }), { status: 200 })
    })
    await open()
    expect(screen.getAllByText('Chat unreachable')).toHaveLength(1)
    expect(screen.getByText('Ming').closest('li')?.textContent).toContain('open the bot and press Start')
  })
})

describe('delete and restore', () => {
  const menuOf = (name: string) => fireEvent.click(screen.getByRole('button', { name: `More actions for ${name}` }))

  it('asks first, says what happens, and sends nothing when cancelled', async () => {
    await open()
    menuOf('Ming')
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete Member…' }))
    const dialog = screen.getByRole('dialog', { hidden: true })
    expect(within(dialog).getByRole('heading', { name: 'Delete Ming?', hidden: true })).toBeTruthy()
    expect(within(dialog).getByText('Ming can no longer sign in.')).toBeTruthy()
    expect(within(dialog).getByText('9000 files (318 GB) move to Trash and are removed for good after 7 days.')).toBeTruthy()
    expect(within(dialog).getByText(/You can restore Ming until/)).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel', hidden: true }))
    expect(posts(fetchMock)).toEqual([])
  })

  it('deletes after confirming, then offers Undo that restores', async () => {
    const harness = await open()
    menuOf('Ming')
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete Member…' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete Member', hidden: true }))
    await waitFor(() => expect(posts(fetchMock)).toHaveLength(1))
    expect(posts(fetchMock)[0]).toMatchObject({ url: '/api/v1/admin/users/delete', body: { identifier: 'ming@example.com', provider: 'email' }, headers: { 'X-Admin-Password': 'pw' } })
    await waitFor(() => expect(harness.toasts.map((toast) => toast.text)).toContain('Ming was deleted'))
    harness.toasts.find((toast) => toast.action)?.action?.run()
    await waitFor(() => expect(posts(fetchMock).at(-1)?.url).toBe('/api/v1/admin/users/restore'))
  })

  it('restores a deleted member with one click, no dialog', async () => {
    const harness = await open()
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }))
    await waitFor(() => expect(posts(fetchMock)[0]?.url).toBe('/api/v1/admin/users/restore'))
    await waitFor(() => expect(harness.toasts.map((toast) => toast.text)).toContain('Gone was restored'))
  })

  it('does not let you delete the account you are signed in with', async () => {
    await open()
    menuOf('Mei')
    const item = screen.getByRole('menuitem', { name: 'You can’t delete the account you’re signed in with.' })
    expect((item as HTMLButtonElement).disabled).toBe(true)
  })

  it('approves and rejects a waiting member on the row, no dialog', async () => {
    await open()
    // The waiting row is first; the rejected row below has an Approve of its own (the way back).
    fireEvent.click(screen.getAllByRole('button', { name: 'Approve' })[0] as HTMLElement)
    await waitFor(() => expect(posts(fetchMock)[0]).toMatchObject({ url: '/api/v1/admin/users/approve', body: { identifier: 'waiting@example.com' } }))
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }))
    await waitFor(() => expect(posts(fetchMock).at(-1)?.url).toBe('/api/v1/admin/users/reject'))
  })
})

describe('erasing files for good', () => {
  it('needs the member name typed, and Enter does not submit', async () => {
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'More actions for Ming' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Empty Trash…' }))
    expect(screen.getByText(/This removes 18 GB \(1234 files\) from the drive/, { exact: false })).toBeTruthy()
    const go = screen.getByRole('button', { name: 'Erase Permanently', hidden: true }) as HTMLButtonElement
    expect(go.disabled).toBe(true)
    const field = screen.getByLabelText('Type Ming to confirm', { selector: 'input' })
    fireEvent.change(field, { target: { value: 'min' } })
    expect(go.disabled).toBe(true)
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(posts(fetchMock)).toEqual([])
    fireEvent.change(field, { target: { value: ' MING ' } })
    expect(go.disabled).toBe(false)
    fireEvent.click(go)
    await waitFor(() => expect(posts(fetchMock)[0]?.url).toBe('/api/v1/admin/trash/purge'))
  })
})

describe('languages', () => {
  it.each([
    ['zh-Hans', '成员 · 2', '已删除'],
    ['zh-Hant', '成員 · 2', '已刪除'],
  ] as const)('reads in %s', async (locale, members, deleted) => {
    const harness = makeHarness()
    render(
      <Providers harness={harness} locale={locale}>
        <AdminContent password="pw" />
      </Providers>,
    )
    await screen.findByText('Mei')
    expect(screen.getByRole('heading', { name: members })).toBeTruthy()
    expect(screen.getByText(deleted)).toBeTruthy()
  })
})
