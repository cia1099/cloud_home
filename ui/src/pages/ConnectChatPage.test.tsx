// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ChatLink, ChatStatus } from '../api/chat'
import type { Locale } from '../i18n/locale'
import { Providers } from '../update/testHarness'
import { makeHarness, stubDialog } from '../update/testSupport'
import { ChatPage } from './ChatPage'

const linked = (unreachable: boolean, provider: ChatStatus['provider'] = 'telegram'): ChatStatus => ({ provider, configured: true, linked: true, chat_name: 'M*** L**', linked_at: '2026-12-01T10:00:00Z', unreachable, bot_username: null, agent_name: null, state: 'ok', stage: null })

const show = async (status: ChatStatus, locale: Locale = 'en') => {
  stubDialog()
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: status }), { status: 200 })))
  render(
    <MemoryRouter>
      <Providers harness={makeHarness()} locale={locale}>
        <ChatPage />
      </Providers>
    </MemoryRouter>,
  )
  await screen.findByText('M*** L**')
}

const unlinked = (provider: ChatStatus['provider']): ChatStatus => ({ provider, configured: true, linked: false, chat_name: null, linked_at: null, unreachable: false, bot_username: null, agent_name: null, state: 'ok', stage: provider === 'line' ? 'awaiting_friend' : 'awaiting_code' })
const lineLink: ChatLink = {
  provider: 'line',
  bot_username: 'cloudhome',
  code: 'K7QX92MD',
  link: 'https://line.me/R/oaMessage/@cloudhome/?K7QX92MD',
  friend_link: 'https://line.me/R/ti/p/@cloudhome',
  expires_at: new Date(Date.now() + 600_000).toISOString(),
}
const telegramLink: ChatLink = { provider: 'telegram', bot_username: 'cloud_home_bot', code: 'K7QX92MD', link: 'https://t.me/cloud_home_bot?start=K7QX92MD', friend_link: null, expires_at: lineLink.expires_at }

/** Shows the Connect page for an unlinked account of the given provider, on a phone-width or desktop-width screen. */
const connect = async (link: ChatLink, phone: boolean, locale: Locale = 'en', current: () => Partial<ChatStatus> = () => ({})) => {
  stubDialog()
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: phone && query.includes('max-width'), addEventListener: () => undefined, removeEventListener: () => undefined }))
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => new Response(JSON.stringify({ data: url.endsWith('/link') ? link : { ...unlinked(link.provider), ...current() } }), { status: 200 })),
  )
  render(
    <MemoryRouter>
      <Providers harness={makeHarness()} locale={locale}>
        <ChatPage />
      </Providers>
    </MemoryRouter>,
  )
  await screen.findByRole('timer')
}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('Connect Telegram, linked chat (R-119)', () => {
  it('tells a member the box cannot reach their chat and keeps Disconnect', async () => {
    await show(linked(true))
    expect((await screen.findByRole('alert')).textContent).toContain('press Start')
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeTruthy()
  })

  it('shows no notice while the chat is reachable', async () => {
    await show(linked(false))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it.each([
    ['zh-Hans', '点“开始”'],
    ['zh-Hant', '按「開始」'],
  ] as const)('speaks %s', async (locale, text) => {
    await show(linked(true), locale)
    expect((await screen.findByRole('alert')).textContent).toContain(text)
  })
})

describe('Connect LINE (R-068)', () => {
  it('desktop: the QR carries the friend link only, the code is selectable text with a countdown and Copy', async () => {
    await connect(lineLink, false)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Connect LINE')
    expect(screen.getByRole('img', { name: /Official Account in LINE/ })).toBeTruthy()
    expect(screen.getByText('K7QX 92MD')).toBeTruthy()
    expect(screen.getByRole('timer').textContent).toMatch(/Valid for \d+:\d\d/)
    expect(screen.getByRole('button', { name: 'Copy Code' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Open LINE on This Computer' }).getAttribute('href')).toBe(lineLink.friend_link)
    expect(screen.queryByRole('link', { name: 'Send Code in LINE' })).toBeNull()
    expect(document.body.innerHTML).not.toContain('Telegram')
  })

  it('desktop: copying the code copies the raw code and shows the waiting note', async () => {
    const writeText = vi.fn(async () => undefined)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    await connect(lineLink, false)
    expect(screen.queryByText(/Waiting for you to send the code/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Copy Code' }))
    expect(writeText).toHaveBeenCalledWith('K7QX92MD')
    expect(await screen.findByText(/Waiting for you to send the code in LINE/)).toBeTruthy()
  })

  it('phone: Add as Friend and Send Code in LINE are both links, always enabled, and the QR is behind a button', async () => {
    await connect(lineLink, true)
    expect(screen.getByRole('link', { name: 'Add as Friend' }).getAttribute('href')).toBe(lineLink.friend_link)
    expect(screen.getByRole('link', { name: 'Send Code in LINE' }).getAttribute('href')).toBe(lineLink.link)
    expect(screen.queryByRole('img', { name: /Official Account in LINE/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Show QR Code for Another Device' }))
    expect(screen.getByRole('img', { name: /Official Account in LINE/ })).toBeTruthy()
  })

  it.each([
    ['zh-Hans', '连接 LINE', '添加好友'],
    ['zh-Hant', '連接 LINE', '加入好友'],
  ] as const)('speaks %s', async (locale, title, add) => {
    await connect(lineLink, true, locale)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(title)
    expect(screen.getByRole('link', { name: add })).toBeTruthy()
  })

  it('linked: provider-neutral labels, the LINE notice and the LINE disconnect text', async () => {
    await show(linked(true, 'line'))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Connect LINE')
    expect((await screen.findByRole('alert')).textContent).toContain('Official Account')
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }))
    expect(await screen.findByText('Disconnect LINE?')).toBeTruthy()
    expect(screen.getByText(/stays in your LINE friends/)).toBeTruthy()
  })
})

describe('Connect Telegram is unchanged (R-091)', () => {
  it('desktop: one step, the QR carries the start link, the open button and the /start message', async () => {
    await connect(telegramLink, false)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Connect Telegram')
    expect(screen.getByRole('img', { name: /bot in Telegram/ })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Open Telegram' }).getAttribute('href')).toBe(telegramLink.link)
    expect(screen.getByText('/start K7QX92MD')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Send Code in LINE' })).toBeNull()
  })

  it('linked: Telegram wording on the unreachable notice and the disconnect dialog', async () => {
    await show(linked(true))
    expect((await screen.findByRole('alert')).textContent).toContain('press Start')
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }))
    expect(await screen.findByText('Disconnect Telegram?')).toBeTruthy()
  })
})

describe('Connect LINE stages and the paused chat (R-068)', () => {
  it('awaiting_friend: no Friend added chip, nothing highlighted', async () => {
    await connect(lineLink, false)
    expect(screen.queryByText('Friend added')).toBeNull()
    expect(document.querySelector('.chat-step.current')).toBeNull()
  })

  it('awaiting_code: step 1 shows Friend added and step 2 is the current one; the phone buttons stay enabled', async () => {
    await connect(lineLink, true, 'en', () => ({ stage: 'awaiting_code' }))
    expect(screen.getByText('Friend added')).toBeTruthy()
    expect(document.querySelector('.chat-step.current h2')?.textContent).toBe('Send the code in the chat')
    expect(screen.getByRole('link', { name: 'Add as Friend' }).getAttribute('href')).toBe(lineLink.friend_link)
    expect(screen.getByRole('link', { name: 'Send Code in LINE' }).getAttribute('href')).toBe(lineLink.link)
  })

  it('the stage follows the poll: friend added appears once the box saw the follow', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let stage: ChatStatus['stage'] = 'awaiting_friend'
    await connect(lineLink, false, 'en', () => ({ stage }))
    expect(screen.queryByText('Friend added')).toBeNull()
    stage = 'awaiting_code'
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100)
    })
    expect(await screen.findByText('Friend added')).toBeTruthy()
  })

  it('chat_in_use: a red alert says the LINE account belongs to another account, the QR stays', async () => {
    await connect(lineLink, false, 'en', () => ({ stage: 'chat_in_use' }))
    const alert = screen.getByRole('alert')
    expect(alert.textContent).toContain('already connected to another account')
    expect(alert.className).toContain('err')
    expect(screen.getByRole('img', { name: /Official Account in LINE/ })).toBeTruthy()
  })

  it('credentials_rejected while connecting: a calm Chat is paused notice, no alert', async () => {
    await connect(lineLink, false, 'en', () => ({ state: 'credentials_rejected' }))
    const note = screen.getByRole('status')
    expect(note.textContent).toContain('Chat is paused')
    expect(note.textContent).toContain('LINE messages')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('credentials_rejected when connected: the same notice above the connected card', async () => {
    await show({ ...linked(false, 'line'), state: 'credentials_rejected' })
    expect(screen.getByRole('status').textContent).toContain('Chat is paused')
  })

  it('connected: the agent name reads "Chat with {name} (@id)"', async () => {
    await show({ ...linked(false, 'line'), agent_name: 'Cloud Home', bot_username: 'cloudhome' })
    expect(screen.getByText('Chat with Cloud Home (@cloudhome)')).toBeTruthy()
  })

  it.each([
    ['zh-Hans', '聊天已暂停', '已添加好友', '该聊天已连接到另一个账户'],
    ['zh-Hant', '聊天已暫停', '已加入好友', '該聊天已連接到另一個帳號'],
  ] as const)('speaks %s', async (locale, paused, added, inUse) => {
    await connect(lineLink, false, locale, () => ({ stage: 'awaiting_code', state: 'credentials_rejected' }))
    expect(screen.getByText(added)).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain(paused)
    cleanup()
    await connect(lineLink, false, locale, () => ({ stage: 'chat_in_use' }))
    expect(screen.getByRole('alert').textContent).toContain(inUse)
  })
})
