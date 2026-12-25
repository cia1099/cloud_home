// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ChatApp, ChatAppStatus, ChatOverview } from '../api/chat'
import type { Locale } from '../i18n/locale'
import { Providers } from '../update/testHarness'
import { makeHarness, stubDialog } from '../update/testSupport'
import { ChatAppsPage } from './ChatAppsPage'

const app = (name: ChatApp, over: Partial<ChatAppStatus> = {}): ChatAppStatus => ({
  app: name,
  enabled: true,
  linked: false,
  chat_name: null,
  linked_at: null,
  unreachable: false,
  bot_username: name === 'line' ? 'cloudhome' : 'cloud_home_bot',
  agent_name: name === 'line' ? 'Cloud Home' : null,
  state: 'ok',
  stage: null,
  quota_warning: null,
  ...over,
})
const linked = (name: ChatApp, over: Partial<ChatAppStatus> = {}) => app(name, { linked: true, chat_name: 'M*** L**', linked_at: '2026-12-01T10:00:00Z', ...over })
const overview = (apps: ChatAppStatus[], allUnreachable = false): ChatOverview => ({ apps, all_unreachable: allUnreachable })
const off = (name: ChatApp) => app(name, { enabled: false, state: 'off', bot_username: null, agent_name: null })

/** Shows the page; every non-GET call is recorded and answered `{ ok: true }`. */
const show = async (data: ChatOverview, locale: Locale = 'en') => {
  stubDialog()
  const calls: string[] = []
  const harness = makeHarness()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'DELETE') {
        calls.push(`DELETE ${url}`)
        return new Response(JSON.stringify({ data: { ok: true } }), { status: 200 })
      }
      return new Response(JSON.stringify({ data: url.endsWith('/auth/me') ? { id: 'u1' } : data }), { status: 200 })
    }),
  )
  render(
    <MemoryRouter>
      <Providers harness={harness} locale={locale}>
        <ChatAppsPage />
      </Providers>
    </MemoryRouter>,
  )
  await waitFor(() => expect(document.querySelector('.skeleton')).toBeNull())
  return { calls, harness }
}

const card = (name: string) => screen.getByRole('region', { name }) as HTMLElement

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('LINE allowance warning (R-068)', () => {
  const cases = [
    ['en', 'low', 'LINE messages are running low', /wait until Jan 1, 2027/],
    ['en', 'reserve_only', 'LINE reminders are paused', /wait until Jan 1, 2027/],
    ['en', 'used_up', 'LINE has no messages left this month', /wait until Jan 1, 2027/],
    ['zh-Hans', 'low', 'LINE 消息快用完了', /2027年1月1日/],
    ['zh-Hans', 'reserve_only', 'LINE 提醒已暂停', /2027年1月1日/],
    ['zh-Hans', 'used_up', '本月 LINE 消息已用完', /2027年1月1日/],
    ['zh-Hant', 'low', 'LINE 訊息快用完了', /2027年1月1日/],
    ['zh-Hant', 'reserve_only', 'LINE 提醒已暫停', /2027年1月1日/],
    ['zh-Hant', 'used_up', '本月 LINE 訊息已用完', /2027年1月1日/],
  ] as const
  it.each(cases)('%s, %s: one callout with the localized reset date', async (locale, level, title, date) => {
    await show(overview([linked('line', { quota_warning: { level, resets_at: '2027-01-01' } })]), locale)
    const callout = screen.getByText(title).closest('.callout') as HTMLElement
    expect(callout.textContent).toMatch(date)
  })

  it('no warning: no callout', async () => {
    await show(overview([linked('line')]))
    expect(document.querySelector('.chat-app-quota')).toBeNull()
  })
})

describe('Settings → Chat Apps (R-068)', () => {
  it('no app set up: says so, no cards and no switch', async () => {
    await show(overview([off('telegram'), off('line')]))
    expect(screen.getByText('Chat is not set up')).toBeTruthy()
    expect(screen.queryByRole('region')).toBeNull()
    expect(screen.queryByRole('switch')).toBeNull()
  })

  it('two apps, one linked: a Connected card with Unlink and a Not connected card with Connect, in a fixed order', async () => {
    await show(overview([linked('telegram'), app('line')]))
    const headings = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)
    expect(headings.indexOf('Telegram')).toBeLessThan(headings.indexOf('LINE'))
    const telegram = within(card('Telegram'))
    expect(telegram.getByText('Connected')).toBeTruthy()
    expect(telegram.getByText(/M\*\*\* L\*\* · Connected Dec 1, 2026/)).toBeTruthy()
    expect(telegram.getByText('Private chat with @cloud_home_bot')).toBeTruthy()
    expect(telegram.getByRole('button', { name: 'Unlink: Telegram' })).toBeTruthy()
    const line = within(card('LINE'))
    expect(line.getByText('Not connected')).toBeTruthy()
    expect(line.getByText('Official Account @cloudhome')).toBeTruthy()
    expect(line.getByRole('link', { name: 'Connect: LINE' }).getAttribute('href')).toBe('/settings/chat/line')
    expect(screen.getByRole('switch')).toBeTruthy()
  })

  it('both linked: the LINE agent reads "Chat with name (@id)"', async () => {
    await show(overview([linked('telegram'), linked('line')]))
    expect(screen.getByText('Chat with Cloud Home (@cloudhome)')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /^Unlink/ })).toHaveLength(2)
    expect(screen.queryByRole('link', { name: /^Connect/ })).toBeNull()
  })

  it('one paused: the chip and sentence sit on that card only', async () => {
    await show(overview([linked('telegram', { state: 'credentials_rejected' }), linked('line')]))
    expect(within(card('Telegram')).getByText('Paused')).toBeTruthy()
    expect(within(card('Telegram')).getByText(/Telegram is paused/)).toBeTruthy()
    expect(within(card('Telegram')).getByText(/Your other chat apps still get every message/)).toBeTruthy()
    expect(within(card('LINE')).getByText('Connected')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('one off with a kept link: Off chip, the sentence, Unlink stays and there is no Connect', async () => {
    await show(overview([linked('telegram'), linked('line', { enabled: false, state: 'off', bot_username: null, agent_name: null })]))
    const line = within(card('LINE'))
    expect(line.getByText('Off')).toBeTruthy()
    expect(line.getByText(/LINE is turned off on this Cloud Home/)).toBeTruthy()
    expect(line.getByRole('button', { name: 'Unlink: LINE' })).toBeTruthy()
  })

  it('an off app nobody linked is not listed, and an off app has no Connect', async () => {
    await show(overview([app('telegram'), off('line')]))
    expect(screen.queryByRole('region', { name: 'LINE' })).toBeNull()
    expect(screen.getByRole('region', { name: 'Telegram' })).toBeTruthy()
  })

  it('all unreachable: one amber notice above the cards, chips say Can’t reach, nothing is unlinked', async () => {
    await show(overview([linked('telegram', { unreachable: true }), linked('line', { unreachable: true })], true))
    expect(screen.getByText('Cloud Home can’t reach you in any chat app')).toBeTruthy()
    expect(within(card('LINE')).getByText('Can’t reach')).toBeTruthy()
    expect(within(card('LINE')).getByText(/blocked or removed the Official Account/)).toBeTruthy()
    expect(within(card('Telegram')).getByText(/blocked the bot/)).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /^Unlink/ })).toHaveLength(2)
  })

  it('unlinking one of two names what stays, then deletes only that app’s link', async () => {
    const { calls, harness } = await show(overview([linked('telegram'), linked('line')]))
    fireEvent.click(screen.getByRole('button', { name: 'Unlink: LINE' }))
    expect(await screen.findByText('Unlink LINE?')).toBeTruthy()
    expect(screen.getByText(/Telegram stays connected/)).toBeTruthy()
    expect(screen.getByText(/stays in your LINE friends/)).toBeTruthy()
    expect(calls).toEqual([])
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Unlink' }))
    await waitFor(() => expect(calls).toEqual(['DELETE /api/v1/me/chat/line']))
    await waitFor(() => expect(harness.toasts.map((toast) => toast.text)).toContain('LINE unlinked'))
  })

  it('unlinking the last one says Approve New Devices turns off', async () => {
    await show(overview([linked('telegram'), app('line')]))
    fireEvent.click(screen.getByRole('button', { name: 'Unlink: Telegram' }))
    expect((await screen.findByRole('alertdialog')).textContent).toContain('This is your last chat app')
  })

  it('a failed load offers Try Again', async () => {
    stubDialog()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { code: 'INTERNAL', message: 'x' } }), { status: 500 })))
    render(
      <MemoryRouter>
        <Providers harness={makeHarness()}>
          <ChatAppsPage />
        </Providers>
      </MemoryRouter>,
    )
    expect(await screen.findByText('Couldn’t load your chat apps')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try Again' })).toBeTruthy()
  })

  it.each([
    ['zh-Hans', '聊天应用', '解除连接', '连接'],
    ['zh-Hant', '通訊軟體', '解除連接', '連接'],
  ] as const)('speaks %s', async (locale, title, unlink, connect) => {
    await show(overview([linked('telegram'), app('line')]), locale)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(title)
    expect(within(card('Telegram')).getByRole('button', { name: `${unlink}: Telegram` })).toBeTruthy()
    expect(within(card('LINE')).getByRole('link', { name: `${connect}: LINE` })).toBeTruthy()
  })
})
