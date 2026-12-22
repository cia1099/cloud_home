// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminChat, AdminChatState, ChatQuota } from '../api/admin'
import type { Locale } from '../i18n/locale'
import { ChatGroup, LINE_GUIDE_URL, TELEGRAM_GUIDE_URL } from './ChatGroup'
import { PAIR_POLL_MS } from './PairDialog'
import { Providers } from './testHarness'
import { makeHarness, stubDialog } from './testSupport'

const chat = (state: AdminChatState, over: Partial<AdminChat> = {}): AdminChat => ({
  provider: 'telegram',
  connected: state === 'ok',
  state,
  state_since: state === 'ok' || state === 'off' ? null : '2026-12-20T08:30:00Z',
  bot_username: null,
  agent_name: null,
  last_checked_at: null,
  members_connected: 0,
  members_total: 0,
  unreachable_members: [],
  quota: null,
  admins: [
    { id: 'a1', label: 'Mei', masked_name: 'M***', paired_at: '2026-12-01T10:00:00Z', unreachable: false },
    { id: 'a2', label: 'Ming', masked_name: 'M****', paired_at: '2026-12-02T10:00:00Z', unreachable: true },
  ],
  ...over,
})

const show = async (data: AdminChat, locale: Locale = 'en') => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data }), { status: 200 })))
  render(
    <Providers harness={makeHarness()} locale={locale}>
      <ChatGroup password="pw" />
    </Providers>,
  )
  await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled())
}

beforeEach(() => {
  stubDialog()
  localStorage.clear()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('chat group on the Administration page', () => {
  it('shows nothing when no chat is set up', async () => {
    await show(chat('off', { provider: 'none', admins: [] }))
    expect(screen.queryByRole('heading', { name: 'Chat' })).toBeNull()
  })

  it('rejected token: a clear notice with the setting name and the guide link', async () => {
    await show(chat('credentials_rejected'))
    const notice = await screen.findByRole('alert')
    expect(notice.textContent).toContain('CHAT_BOT_TOKEN')
    expect(notice.textContent).toContain('/opt/cloud_home/.env')
    expect(notice.textContent).toContain('every 15 minutes')
    expect(screen.getByRole('link', { name: /Open the Telegram guide/ }).getAttribute('href')).toBe(TELEGRAM_GUIDE_URL)
  })

  it('LINE rejected token: names the channel access token in CHAT_BOT_TOKEN and links no guide', async () => {
    await show(chat('credentials_rejected', { provider: 'line' }))
    const notice = await screen.findByRole('alert')
    expect(notice.textContent).toContain('LINE rejected the access token')
    expect(notice.textContent).toContain('channel access token')
    expect(notice.textContent).toContain('CHAT_BOT_TOKEN')
    expect(notice.textContent).not.toContain('Telegram')
    expect(screen.getByRole('link', { name: /Open Setup Help/ }).getAttribute('href')).toBe(LINE_GUIDE_URL)
  })

  it('LINE temporary failure names LINE', async () => {
    await show(chat('temporary_failure', { provider: 'line' }))
    expect((await screen.findByRole('status')).textContent).toContain('can’t reach LINE')
  })

  it('temporary failure: a calm note with the time, no alert and no guide link', async () => {
    await show(chat('temporary_failure'))
    const note = await screen.findByRole('status')
    expect(note.textContent).toContain('can’t reach Telegram')
    expect(note.textContent).toMatch(/since .*20/)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('healthy chat: no notice, and only the unreachable admin is marked', async () => {
    await show(chat('ok'))
    await screen.findByText('Mei')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getAllByText('Chat unreachable')).toHaveLength(1)
    expect(screen.getByText('Ming').closest('li')?.textContent).toContain('Chat unreachable')
    expect(screen.getByText(/send it any message/)).toBeTruthy()
  })

  it('no unreachable admin: no explanation line', async () => {
    await show(chat('ok', { admins: [{ id: 'a1', label: 'Mei', masked_name: 'M***', paired_at: '2026-12-01T10:00:00Z', unreachable: false }] }))
    await screen.findByText('Mei')
    expect(screen.queryByText(/send it any message/)).toBeNull()
  })

  it.each([
    ['zh-Hans', '被拒绝', '暂时连不上', '聊天无法送达'],
    ['zh-Hant', '被拒絕', '暫時連不上', '聊天無法送達'],
  ] as const)('speaks %s', async (locale, rejected, temporary, unreachable) => {
    await show(chat('credentials_rejected'), locale)
    expect((await screen.findByRole('alert')).textContent).toContain(rejected)
    expect(screen.getByText(unreachable)).toBeTruthy()
    cleanup()
    await show(chat('temporary_failure'), locale)
    expect((await screen.findByRole('status')).textContent).toContain(temporary)
  })
})

const quota = (over: Partial<ChatQuota> = {}): ChatQuota => ({
  state: 'known',
  limit: 200,
  used: 130,
  remaining: 70,
  warn_at: 160,
  reserve_at: 180,
  resets_at: '2027-01-01',
  updated_at: '2026-12-20T08:30:00Z',
  ...over,
})
const line = (over: Partial<AdminChat> = {}) =>
  chat('ok', { provider: 'line', bot_username: 'cloudhome', agent_name: 'Cloud Home', last_checked_at: '2026-12-20T08:30:00Z', members_connected: 2, members_total: 5, quota: quota(), ...over })

describe('LINE status, members and Check Now (R-068)', () => {
  it('shows the account, the chip, last checked and members connected', async () => {
    await show(line())
    expect(await screen.findByText('Cloud Home')).toBeTruthy()
    expect(screen.getByText('Official Account @cloudhome')).toBeTruthy()
    expect(screen.getByText('Working')).toBeTruthy()
    expect(screen.getByText(/Last checked .*20/)).toBeTruthy()
    expect(screen.getByText('2 of 5')).toBeTruthy()
  })

  it('paused chip when the token was rejected', async () => {
    await show(line({ state: 'credentials_rejected', connected: false }))
    expect(await screen.findByText('Paused')).toBeTruthy()
  })

  it('names the members the chat cannot reach', async () => {
    await show(line({ unreachable_members: ['Ming Li', 'Ana'] }))
    const note = await screen.findByText(/Ming Li and Ana blocked or removed the Official Account/)
    expect(note).toBeTruthy()
    expect(screen.getByText('Some chats can’t be reached')).toBeTruthy()
  })

  it('Check Now posts to /admin/chat/check and shows the fresh status', async () => {
    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push(`${init?.method ?? 'GET'} ${url}`)
        const data = init?.method === 'POST' ? line({ members_connected: 4 }) : line()
        return new Response(JSON.stringify({ data }), { status: 200 })
      }),
    )
    render(
      <Providers harness={makeHarness()}>
        <ChatGroup password="pw" />
      </Providers>,
    )
    await screen.findByText('2 of 5')
    fireEvent.click(screen.getByRole('button', { name: 'Check Now' }))
    expect(await screen.findByText('4 of 5')).toBeTruthy()
    expect(calls).toContain('POST /api/v1/admin/chat/check')
  })
})

describe('Monthly LINE Messages quota card (R-068)', () => {
  it('enough left: green chip, meter with text, reserve marker at the reserve line, closed disclosure', async () => {
    await show(line())
    const meter = await screen.findByRole('meter')
    expect(meter.getAttribute('aria-label')).toBe('Monthly LINE Messages: 130 of 200 used')
    expect(meter.getAttribute('aria-valuenow')).toBe('130')
    expect(meter.getAttribute('aria-valuemax')).toBe('200')
    expect((meter.querySelector('.au-reserve') as HTMLElement).style.insetInlineStart).toBe('90%')
    expect(screen.getByText('Enough left')).toBeTruthy()
    expect(screen.getByText('70 left')).toBeTruthy()
    expect(screen.getByText('Resets on Jan 1, 2027')).toBeTruthy()
    expect(document.querySelector('details')?.hasAttribute('open')).toBe(false)
    expect(screen.queryByText('Running low on LINE messages')).toBeNull()
  })

  it('running low (160): amber chip and callout, disclosure open', async () => {
    await show(line({ quota: quota({ used: 164, remaining: 36 }) }))
    expect(await screen.findByText('Running low')).toBeTruthy()
    expect(screen.getByText('Running low on LINE messages')).toBeTruthy()
    expect(screen.getByText(/At 180, Cloud Home pauses reminders and sign-in alerts/)).toBeTruthy()
    expect(document.querySelector('details')?.hasAttribute('open')).toBe(true)
  })

  it('reserve reached (180): reminders are already paused', async () => {
    await show(line({ quota: quota({ used: 185, remaining: 15 }) }))
    expect(await screen.findByText(/Reminders and sign-in alerts are paused/)).toBeTruthy()
  })

  it('used up (200): red chip, alert with the reset date', async () => {
    await show(line({ quota: quota({ used: 200, remaining: 0 }) }))
    expect(await screen.findByText('Used up')).toBeTruthy()
    const alert = screen.getByText('No LINE messages left this month').closest('[role=alert]')
    expect(alert?.textContent).toContain('until Jan 1, 2027')
  })

  it('unavailable: grey Unknown chip, no meter, Check Now offered, sending not affected', async () => {
    await show(line({ quota: quota({ state: 'unavailable', limit: null, used: null, remaining: null, warn_at: null, reserve_at: null, updated_at: null }) }))
    expect(await screen.findByText('LINE usage unavailable')).toBeTruthy()
    expect(screen.getByText('Unknown')).toBeTruthy()
    expect(screen.queryByRole('meter')).toBeNull()
    expect(screen.getAllByRole('button', { name: 'Check Now' })).toHaveLength(2)
  })

  it('unlimited: No monthly limit, the number sent, no meter', async () => {
    await show(line({ quota: quota({ state: 'unlimited', limit: null, remaining: null, warn_at: null, reserve_at: null, used: 12 }) }))
    expect((await screen.findAllByText('No monthly limit')).length).toBe(1)
    expect(screen.getByText('Your LINE plan has no cap on messages. 12 sent this month.')).toBeTruthy()
    expect(screen.queryByRole('meter')).toBeNull()
  })

  it('Telegram has no quota card', async () => {
    await show(chat('ok'))
    await screen.findByText('Mei')
    expect(screen.queryByText('Monthly LINE Messages')).toBeNull()
  })

  it.each([
    ['zh-Hans', '每月 LINE 消息额度', '余量充足'],
    ['zh-Hant', '每月 LINE 訊息額度', '額度充足'],
  ] as const)('speaks %s', async (locale, title, ok) => {
    await show(line(), locale)
    expect(await screen.findByText(title)).toBeTruthy()
    expect(screen.getByText(ok)).toBeTruthy()
  })
})

describe('Pair an Administrator and Unpair (R-068)', () => {
  const pairing = { code: 'K7QX92MD', expires_at: new Date(Date.now() + 600_000).toISOString(), bot_username: 'cloudhome', friend_link: 'https://line.me/R/ti/p/@cloudhome', link: 'https://line.me/R/oaMessage/@cloudhome/?%2Fpair%20K7QX92MD' }

  /** A box whose admin list grows (`paired`) once the test says so. */
  const box = (base: AdminChat, grown: AdminChat) => {
    const state = { paired: false, gets: 0, calls: [] as string[] }
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        state.calls.push(`${method} ${url}`)
        if (method === 'POST') return new Response(JSON.stringify({ data: pairing }), { status: 200 })
        if (method === 'DELETE') return new Response(JSON.stringify({ data: { id: 'a1', label: 'Mei' } }), { status: 200 })
        state.gets += 1
        return new Response(JSON.stringify({ data: state.paired ? grown : base }), { status: 200 })
      }),
    )
    return state
  }
  const grownAdmins = (base: AdminChat): AdminChat => ({ ...base, admins: [...base.admins, { id: 'a3', label: 'Kai', masked_name: 'K**', paired_at: '2026-12-22T10:00:00Z', unreachable: false }] })
  const open = async () => {
    const harness = makeHarness()
    render(
      <Providers harness={harness}>
        <ChatGroup password="pw" />
      </Providers>,
    )
    await screen.findByText('Mei')
    fireEvent.click(screen.getByRole('button', { name: /Pair an Administrator/ }))
    await screen.findByText('/pair K7QX92MD')
    return harness
  }

  afterEach(() => vi.useRealTimers())

  it('LINE on desktop: friend QR and the selectable /pair message; polling success closes it with a toast', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const base = line()
    const state = box(base, grownAdmins(base))
    const harness = await open()
    expect(screen.getByRole('img', { name: /Official Account in LINE/ })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Send Pairing Message in LINE' })).toBeNull()
    expect(screen.getByText(/Waiting for the message/)).toBeTruthy()
    const before = state.gets
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PAIR_POLL_MS + 100)
    })
    expect(state.gets).toBeGreaterThan(before)
    expect(screen.getByText('/pair K7QX92MD')).toBeTruthy()
    state.paired = true
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PAIR_POLL_MS + 100)
    })
    await waitFor(() => expect(screen.queryByText('/pair K7QX92MD')).toBeNull())
    expect(harness.toasts.map((toast) => toast.text)).toContain('Kai is paired')
    expect(screen.getByText('Kai')).toBeTruthy()
  })

  it('stops polling when the dialog is closed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const base = line()
    const state = box(base, grownAdmins(base))
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.queryByText('/pair K7QX92MD')).toBeNull()
    const gets = state.gets
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PAIR_POLL_MS * 3)
    })
    expect(state.gets).toBe(gets)
  })

  it('a code that was not used expires: the countdown is replaced by Get New Code', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const base = line()
    box(base, grownAdmins(base))
    await open()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(601_000)
    })
    expect(screen.getByText('This code has expired')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Get New Code' })).toBeTruthy()
  })

  it('LINE on a phone: Add as Friend and Send Pairing Message in LINE links', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width'), addEventListener: () => undefined, removeEventListener: () => undefined }))
    const base = line()
    box(base, grownAdmins(base))
    await open()
    expect(screen.getByRole('link', { name: 'Add as Friend' }).getAttribute('href')).toBe(pairing.friend_link)
    expect(screen.getByRole('link', { name: 'Send Pairing Message in LINE' }).getAttribute('href')).toBe(pairing.link)
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('Telegram: only the /pair message, no QR and no friend step', async () => {
    const base = chat('ok', { bot_username: 'cloud_home_bot' })
    box(base, grownAdmins(base))
    await open()
    expect(screen.queryByRole('img')).toBeNull()
    expect(screen.queryByText('Add Cloud Home as a friend in LINE.')).toBeNull()
    expect(screen.getByText('Send this message in the chat.')).toBeTruthy()
  })

  it('Unpair asks first, names the consequence, then deletes the administrator', async () => {
    const base = line({ admins: [{ id: 'a1', label: 'Mei', masked_name: 'M***', paired_at: '2026-12-01T10:00:00Z', unreachable: false }] })
    const state = box(base, { ...base, admins: [] })
    const harness = makeHarness()
    render(
      <Providers harness={harness}>
        <ChatGroup password="pw" />
      </Providers>,
    )
    await screen.findByText('Mei')
    fireEvent.click(screen.getByRole('button', { name: 'Unpair: Mei' }))
    expect(await screen.findByText('Unpair Mei?')).toBeTruthy()
    expect(screen.getByText(/stops getting approval requests in LINE/)).toBeTruthy()
    expect(state.calls.some((call) => call.startsWith('DELETE'))).toBe(false)
    state.paired = true
    fireEvent.click(screen.getByRole('button', { name: 'Unpair' }))
    await waitFor(() => expect(state.calls).toContain('DELETE /api/v1/admin/chat/admins/a1'))
    await waitFor(() => expect(screen.queryByText('Mei')).toBeNull())
    expect(harness.toasts.map((toast) => toast.text)).toContain('Mei unpaired')
  })
})
