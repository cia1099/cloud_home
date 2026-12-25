// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminAccount, AdminChat, AdminChatApp, ChatQuota } from '../api/admin'
import type { ChatAppState } from '../api/chat'
import type { Locale } from '../i18n/locale'
import { ChatGroup, LINE_GUIDE_URL, TELEGRAM_GUIDE_URL } from './ChatGroup'
import { PAIR_POLL_MS } from './PairDialog'
import { Providers } from './testHarness'
import { makeHarness, stubDialog } from './testSupport'

const mei = { id: 'a1', label: 'Mei', masked_name: 'M***', paired_at: '2026-12-01T10:00:00Z', unreachable: false }
const ming = { id: 'a2', label: 'Ming', masked_name: 'M****', paired_at: '2026-12-02T10:00:00Z', unreachable: true }

/** One app as `GET /admin/chat` reports it; defaults to Telegram, on and healthy, with two paired administrators. */
const app = (state: ChatAppState, over: Partial<AdminChatApp> = {}): AdminChatApp => ({
  app: 'telegram',
  enabled: state !== 'off',
  state,
  state_since: state === 'ok' || state === 'off' ? null : '2026-12-20T08:30:00Z',
  bot_username: null,
  last_checked_at: null,
  members_connected: 0,
  unreachable_members: [],
  quota: null,
  admins: [mei, ming],
  ...over,
})
const chat = (...apps: AdminChatApp[]): AdminChat => ({ members_total: 5, apps })
const telegram = (state: ChatAppState = 'ok', over: Partial<AdminChatApp> = {}) => chat(app(state, over))

const person = (id: string, username: string, links: AdminAccount['chat_links']): AdminAccount => ({ id, username, deleted_at: null, chat_links: links }) as AdminAccount // a test double: only the fields the list reads

const show = async (data: AdminChat, locale: Locale = 'en', accounts: AdminAccount[] = [], onRemoveLink: (account: AdminAccount, app: string) => void = () => undefined) => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data }), { status: 200 })))
  render(
    <Providers harness={makeHarness()} locale={locale}>
      <ChatGroup password="pw" accounts={accounts} onRemoveLink={onRemoveLink} />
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

describe('chat apps on the Administration page', () => {
  it('no app set up: says so and offers the Setup Help, no blocks', async () => {
    await show(chat(app('off', { admins: [] }), app('off', { app: 'line', admins: [] })))
    expect(await screen.findByText('No chat app is set up')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Open Setup Help/ }).getAttribute('href')).toBe(TELEGRAM_GUIDE_URL)
    expect(screen.queryByRole('heading', { name: 'Telegram' })).toBeNull()
  })

  it('two apps: one block each, in the order Telegram then LINE', async () => {
    await show(chat(app('ok', { bot_username: 'cloud_home_bot' }), app('ok', { app: 'line', bot_username: 'cloudhome', admins: [] })))
    const names = (await screen.findAllByRole('heading', { level: 3 })).map((heading) => heading.textContent)
    expect(names.indexOf('Telegram')).toBeGreaterThanOrEqual(0)
    expect(names.indexOf('Telegram')).toBeLessThan(names.indexOf('LINE'))
    expect(screen.getByText('Bot @cloud_home_bot')).toBeTruthy()
    expect(screen.getByText('Official Account @cloudhome')).toBeTruthy()
  })

  it('Telegram paused, LINE fine: the red notice and the Paused chip belong to Telegram only', async () => {
    await show(chat(app('credentials_rejected', { members_connected: 0 }), app('ok', { app: 'line', members_connected: 2, admins: [] })))
    const notice = await screen.findByRole('alert')
    expect(notice.textContent).toContain('Telegram rejected the bot token')
    expect(notice.textContent).toContain('every 15 minutes')
    expect(notice.textContent).toContain('Your other chat apps keep working')
    expect(notice.textContent).not.toContain('CHAT_')
    expect(notice.textContent).not.toContain('.env')
    expect(within(notice).getByRole('link', { name: /Open Setup Help/ }).getAttribute('href')).toBe(TELEGRAM_GUIDE_URL)
    const telegramBlock = screen.getByRole('heading', { name: 'Telegram' }).closest('section')!
    const lineBlock = screen.getByRole('heading', { name: 'LINE' }).closest('section')!
    expect(within(telegramBlock).getByText('Paused')).toBeTruthy()
    expect(within(lineBlock).getByText('Working')).toBeTruthy()
    expect(within(lineBlock).queryByRole('alert')).toBeNull()
    expect(within(lineBlock).getByText('2 of 5')).toBeTruthy()
  })

  it('LINE rejected token: names the channel access token and links the LINE guide', async () => {
    await show(chat(app('ok'), app('credentials_rejected', { app: 'line', admins: [] })))
    const notice = await screen.findByRole('alert')
    expect(notice.textContent).toContain('LINE rejected the access token')
    expect(notice.textContent).toContain('channel access token')
    expect(notice.textContent).not.toContain('Telegram')
    expect(within(notice).getByRole('link', { name: /Open Setup Help/ }).getAttribute('href')).toBe(LINE_GUIDE_URL)
  })

  it('temporary failure: a calm note naming the app and the time, no alert', async () => {
    await show(chat(app('temporary_failure', { app: 'line', admins: [] })))
    const note = await screen.findByRole('status')
    expect(note.textContent).toContain('can’t reach LINE')
    expect(note.textContent).toMatch(/since .*20/)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('an app that is off keeps its links: grey Off chip, one sentence, no Check Now, quota or pairing', async () => {
    await show(chat(app('ok'), app('off', { app: 'line', members_connected: 2, admins: [mei] })))
    await screen.findByText('Off')
    expect(screen.getByText(/No keys are set for LINE/)).toBeTruthy()
    expect(screen.getByText(/The 2 links people made are kept/)).toBeTruthy()
    const lineBlock = screen.getByRole('heading', { name: 'LINE' }).closest('section')!
    expect(within(lineBlock).queryByRole('button', { name: /Check Now/ })).toBeNull()
    expect(within(lineBlock).queryByRole('button', { name: /Pair an Administrator/ })).toBeNull()
    expect(screen.queryByText('Monthly LINE Messages')).toBeNull()
  })

  it('healthy: no notice, and only the unreachable admin is marked', async () => {
    await show(telegram('ok'))
    await screen.findByText('Mei')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getAllByText('Can’t reach')).toHaveLength(1)
    expect(screen.getByText('Ming').closest('li')?.textContent).toContain('Can’t reach')
    expect(screen.getByText(/send it any message/)).toBeTruthy()
  })

  it('no unreachable admin: no explanation line', async () => {
    await show(telegram('ok', { admins: [mei] }))
    await screen.findByText('Mei')
    expect(screen.queryByText(/send it any message/)).toBeNull()
  })

  it.each([
    ['zh-Hans', '拒绝了机器人令牌', '暂时连不上', '无法送达'],
    ['zh-Hant', '拒絕了機器人權杖', '暫時連不上', '無法送達'],
  ] as const)('speaks %s', async (locale, rejected, temporary, unreachable) => {
    await show(telegram('credentials_rejected'), locale)
    expect((await screen.findByRole('alert')).textContent).toContain(rejected)
    expect(screen.getByText(unreachable)).toBeTruthy()
    cleanup()
    await show(telegram('temporary_failure'), locale)
    expect((await screen.findByRole('status')).textContent).toContain(temporary)
  })
})

describe('Chat links (R-068)', () => {
  const both = chat(app('ok', { members_connected: 2 }), app('ok', { app: 'line', members_connected: 1, admins: [] }))

  it('one row per person and app, each with its own Remove Chat Link', async () => {
    const removed: string[] = []
    await show(both, 'en', [person('u1', 'Mei Chen', [{ app: 'telegram', unreachable: false }, { app: 'line', unreachable: true }]), person('u2', 'Ming Li', [{ app: 'telegram', unreachable: false }]), person('u3', 'Nobody', [])], (account, linked) => removed.push(`${account.id}:${linked}`))
    const row = (await screen.findByRole('button', { name: 'Remove Chat Link: Mei Chen (LINE)' })).closest('li')!
    expect(row.textContent).toContain('Can’t reach')
    fireEvent.click(screen.getByRole('button', { name: 'Remove Chat Link: Mei Chen (Telegram)' }))
    fireEvent.click(row.querySelector('button')!)
    expect(removed).toEqual(['u1:telegram', 'u1:line'])
    expect(screen.getAllByRole('button', { name: /^Remove Chat Link/ })).toHaveLength(3)
    expect(screen.queryByText('Nobody')).toBeNull()
  })

  it('a link on an app that is off says Off and can still be removed', async () => {
    await show(chat(app('ok'), app('off', { app: 'line', members_connected: 1, admins: [] })), 'en', [person('u1', 'Mei Chen', [{ app: 'line', unreachable: false }])])
    const row = (await screen.findByRole('button', { name: 'Remove Chat Link: Mei Chen (LINE)' })).closest('li')!
    expect(row.textContent).toContain('Off')
  })

  it('no one linked: no list', async () => {
    await show(both, 'en', [person('u3', 'Nobody', [])])
    await screen.findAllByText('Working')
    expect(screen.queryByText('Chat links')).toBeNull()
  })
})

const quota = (over: Partial<ChatQuota> = {}): ChatQuota => ({
  state: 'known',
  limit: 200,
  used: 130,
  remaining: 70,
  warn_at: 160,
  reserve: 20,
  reserve_at: 180,
  resets_at: '2027-01-01',
  updated_at: '2026-12-20T08:30:00Z',
  ...over,
})
const lineApp = (state: ChatAppState, over: Partial<AdminChatApp> = {}) =>
  app(state, { app: 'line', bot_username: 'cloudhome', last_checked_at: '2026-12-20T08:30:00Z', members_connected: 2, quota: quota(), ...over })
const line = (over: Partial<AdminChatApp> = {}) => chat(lineApp('ok', over))

describe('LINE status, members and Check Now (R-068)', () => {
  it('shows the account, the chip, last checked and members connected', async () => {
    await show(line())
    expect(await screen.findByRole('heading', { name: 'LINE' })).toBeTruthy()
    expect(screen.getByText('Official Account @cloudhome')).toBeTruthy()
    expect(screen.getByText('Working')).toBeTruthy()
    expect(screen.getByText(/Last checked .*20/)).toBeTruthy()
    expect(screen.getByText('2 of 5')).toBeTruthy()
  })

  it('paused chip when the token was rejected', async () => {
    await show(chat(lineApp('credentials_rejected', { members_connected: 0 })))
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
        <ChatGroup password="pw" accounts={[]} onRemoveLink={() => undefined} />
      </Providers>,
    )
    await screen.findByText('2 of 5')
    fireEvent.click(screen.getByRole('button', { name: 'Check Now' }))
    expect(await screen.findByText('4 of 5')).toBeTruthy()
    expect(calls).toContain('POST /api/v1/admin/chat/check?app=line')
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
    expect(screen.getByText(/At 180, Cloud Home pauses reminders and sign-in alerts to keep the last 20 messages/)).toBeTruthy()
    expect(screen.getByText('At 160 used, every member linked on LINE gets one message. Members can’t turn it off.')).toBeTruthy()
    expect(screen.getByText(/The last 20 messages are kept: 2 per member on LINE, at least 5\. At 180 used/)).toBeTruthy()
    expect(document.querySelector('details')?.hasAttribute('open')).toBe(true)
  })

  it('reserve reached (180): reminders are already paused', async () => {
    await show(line({ quota: quota({ used: 185, remaining: 15 }) }))
    expect(await screen.findByText(/Reminders and sign-in alerts are paused to keep the last 20 messages/)).toBeTruthy()
  })

  it('used up (200): red chip, alert with the reset date', async () => {
    await show(line({ quota: quota({ used: 200, remaining: 0 }) }))
    expect(await screen.findByText('Used up')).toBeTruthy()
    const alert = screen.getByText('No LINE messages left this month').closest('[role=alert]')
    expect(alert?.textContent).toContain('until Jan 1, 2027')
  })

  it('unavailable: grey Unknown chip, no meter, Check Now offered, sending not affected', async () => {
    await show(line({ quota: quota({ state: 'unavailable', limit: null, used: null, remaining: null, warn_at: null, reserve: null, reserve_at: null, updated_at: null }) }))
    expect(await screen.findByText('LINE usage unavailable')).toBeTruthy()
    expect(screen.getByText('Unknown')).toBeTruthy()
    expect(screen.queryByRole('meter')).toBeNull()
    expect(screen.getAllByRole('button', { name: 'Check Now' })).toHaveLength(2)
  })

  it('unlimited: No monthly limit, the number sent, no meter', async () => {
    await show(line({ quota: quota({ state: 'unlimited', limit: null, remaining: null, warn_at: null, reserve: null, reserve_at: null, used: 12 }) }))
    expect((await screen.findAllByText('No monthly limit')).length).toBe(1)
    expect(screen.getByText('Your LINE plan has no cap on messages. 12 sent this month.')).toBeTruthy()
    expect(screen.queryByRole('meter')).toBeNull()
  })

  it('Telegram has no quota card, and with both apps the card sits inside the LINE block only', async () => {
    await show(telegram('ok'))
    await screen.findByText('Mei')
    expect(screen.queryByText('Monthly LINE Messages')).toBeNull()
    cleanup()
    await show(chat(app('ok'), lineApp('ok', { admins: [] })))
    const quotaTitle = await screen.findByText('Monthly LINE Messages')
    expect(quotaTitle.closest('section.au-chat-app')).toBe(screen.getByRole('heading', { name: 'LINE' }).closest('section'))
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
    const state = { paired: false, gets: 0, calls: [] as string[], bodies: [] as string[] }
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        state.calls.push(`${method} ${url}`)
        if (method === 'POST') {
          state.bodies.push(String(init?.body))
          return new Response(JSON.stringify({ data: pairing }), { status: 200 })
        }
        if (method === 'DELETE') return new Response(JSON.stringify({ data: { id: 'a1', label: 'Mei' } }), { status: 200 })
        state.gets += 1
        return new Response(JSON.stringify({ data: state.paired ? grown : base }), { status: 200 })
      }),
    )
    return state
  }
  const grownAdmins = (base: AdminChat): AdminChat => ({ ...base, apps: base.apps.map((entry) => ({ ...entry, admins: [...entry.admins, { id: 'a3', label: 'Kai', masked_name: 'K**', paired_at: '2026-12-22T10:00:00Z', unreachable: false }] })) })
  const open = async () => {
    const harness = makeHarness()
    render(
      <Providers harness={harness}>
        <ChatGroup password="pw" accounts={[]} onRemoveLink={() => undefined} />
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
    expect(screen.getByRole('dialog', { name: 'Pair an Administrator · LINE' })).toBeTruthy()
    expect(state.bodies).toEqual(['{"app":"line"}'])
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

  it('pairing in one app does not touch the other block', async () => {
    const base = chat(app('ok', { admins: [mei] }), lineApp('ok', { admins: [] }))
    const state = box(base, base)
    const harness = makeHarness()
    render(
      <Providers harness={harness}>
        <ChatGroup password="pw" accounts={[]} onRemoveLink={() => undefined} />
      </Providers>,
    )
    await screen.findByText('Mei')
    fireEvent.click(screen.getByRole('button', { name: 'Pair an Administrator (LINE)' }))
    await screen.findByText('/pair K7QX92MD')
    expect(state.bodies).toEqual(['{"app":"line"}'])
  })

  it('Telegram: only the /pair message, no QR and no friend step', async () => {
    const base = telegram('ok', { bot_username: 'cloud_home_bot' })
    const state = box(base, grownAdmins(base))
    await open()
    expect(state.bodies).toEqual(['{"app":"telegram"}'])
    expect(screen.queryByRole('img')).toBeNull()
    expect(screen.queryByText('Add Cloud Home as a friend in LINE.')).toBeNull()
    expect(screen.getByText('Send this message in the chat.')).toBeTruthy()
  })

  it('Unpair asks first, names the consequence, then deletes the administrator', async () => {
    const base = line({ admins: [mei] })
    const state = box(base, line({ admins: [] }))
    const harness = makeHarness()
    render(
      <Providers harness={harness}>
        <ChatGroup password="pw" accounts={[]} onRemoveLink={() => undefined} />
      </Providers>,
    )
    await screen.findByText('Mei')
    fireEvent.click(screen.getByRole('button', { name: 'Unpair: Mei (LINE)' }))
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
