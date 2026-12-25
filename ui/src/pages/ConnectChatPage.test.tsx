// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ChatApp, ChatAppStatus, ChatLink } from '../api/chat'
import type { Locale } from '../i18n/locale'
import { Providers } from '../update/testHarness'
import { makeHarness, stubDialog } from '../update/testSupport'
import { ConnectChatPage } from './ConnectChatPage'

const status = (app: ChatApp, over: Partial<ChatAppStatus> = {}): ChatAppStatus => ({
  app,
  enabled: true,
  linked: false,
  chat_name: null,
  linked_at: null,
  unreachable: false,
  bot_username: null,
  agent_name: null,
  state: 'ok',
  stage: app === 'line' ? 'awaiting_friend' : 'awaiting_code',
  quota_warning: null,
  ...over,
})
const overview = (...apps: ChatAppStatus[]) => ({ all_unreachable: false, apps })

const lineLink: ChatLink = {
  app: 'line',
  bot_username: 'cloudhome',
  code: 'K7QX92MD',
  link: 'https://line.me/R/oaMessage/@cloudhome/?K7QX92MD',
  friend_link: 'https://line.me/R/ti/p/@cloudhome',
  expires_at: new Date(Date.now() + 600_000).toISOString(),
}
const telegramLink: ChatLink = { app: 'telegram', bot_username: 'cloud_home_bot', code: 'K7QX92MD', link: 'https://t.me/cloud_home_bot?start=K7QX92MD', friend_link: null, expires_at: lineLink.expires_at }

const mount = (app: string, locale: Locale) =>
  render(
    <MemoryRouter initialEntries={[`/settings/chat/${app}`]}>
      <Providers harness={makeHarness()} locale={locale}>
        <Routes>
          <Route path="/settings/chat" element={<p>chat apps list</p>} />
          <Route path="/settings/chat/:app" element={<ConnectChatPage />} />
        </Routes>
      </Providers>
    </MemoryRouter>,
  )

/** Shows the Connect page for an unlinked account, on a phone-width or desktop-width screen. `current` overrides what the box reports for this app on every poll. */
const connect = async (link: ChatLink, phone: boolean, locale: Locale = 'en', current: () => Partial<ChatAppStatus> = () => ({})) => {
  stubDialog()
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: phone && query.includes('max-width'), addEventListener: () => undefined, removeEventListener: () => undefined }))
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => new Response(JSON.stringify({ data: url.endsWith('/link') ? link : overview(status(link.app, current())) }), { status: 200 })),
  )
  mount(link.app, locale)
  await screen.findByRole('timer')
}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('routing and leaving the page', () => {
  it('an unknown app goes back to the list', async () => {
    stubDialog()
    mount('whatsapp', 'en')
    expect(await screen.findByText('chat apps list')).toBeTruthy()
  })

  it('an app the box has turned off goes back to the list and issues no code', async () => {
    stubDialog()
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ data: overview(status('line', { enabled: false })) }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    mount('line', 'en')
    expect(await screen.findByText('chat apps list')).toBeTruthy()
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false)
  })

  it('asks for a code of this app only, and returns to the list with a toast once the link shows up', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    stubDialog()
    let linked = false
    const bodies: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === 'POST') {
          bodies.push(String(init.body))
          return new Response(JSON.stringify({ data: telegramLink }), { status: 200 })
        }
        return new Response(JSON.stringify({ data: overview(status('telegram', { linked })) }), { status: 200 })
      }),
    )
    const harness = makeHarness()
    render(
      <MemoryRouter initialEntries={['/settings/chat/telegram']}>
        <Providers harness={harness}>
          <Routes>
            <Route path="/settings/chat" element={<p>chat apps list</p>} />
            <Route path="/settings/chat/:app" element={<ConnectChatPage />} />
          </Routes>
        </Providers>
      </MemoryRouter>,
    )
    await screen.findByRole('timer')
    expect(bodies).toEqual(['{"app":"telegram"}'])
    linked = true
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100)
    })
    expect(await screen.findByText('chat apps list')).toBeTruthy()
    expect(harness.toasts.map((toast) => toast.text)).toContain('Telegram connected')
  })

  it('a load error offers Try Again', async () => {
    stubDialog()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { code: 'INTERNAL', message: 'x' } }), { status: 500 })))
    mount('line', 'en')
    expect(await screen.findByRole('button', { name: 'Try Again' })).toBeTruthy()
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

})

describe('Connect Telegram (R-091)', () => {
  it('desktop: one step, the QR carries the start link, the open button and the /start message', async () => {
    await connect(telegramLink, false)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Connect Telegram')
    expect(screen.getByRole('img', { name: /bot in Telegram/ })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Open Telegram' }).getAttribute('href')).toBe(telegramLink.link)
    expect(screen.getByText('/start K7QX92MD')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Send Code in LINE' })).toBeNull()
  })

})

describe('Connect LINE stages and a paused app (R-068)', () => {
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
    let stage: ChatAppStatus['stage'] = 'awaiting_friend'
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

  it('a paused app while connecting: a calm notice that names the app and says the other apps still work, no alert', async () => {
    await connect(lineLink, false, 'en', () => ({ state: 'credentials_rejected' }))
    const note = screen.getByRole('status')
    expect(note.textContent).toContain('LINE is paused')
    expect(note.textContent).toContain('Your other chat apps still get every message')
    expect(screen.queryByRole('alert')).toBeNull()
  })



  it.each([
    ['zh-Hans', 'LINE 已暂停', '已添加好友', '该聊天已连接到另一个账户'],
    ['zh-Hant', 'LINE 已暫停', '已加入好友', '該聊天已連接到另一個帳號'],
  ] as const)('speaks %s', async (locale, paused, added, inUse) => {
    await connect(lineLink, false, locale, () => ({ stage: 'awaiting_code', state: 'credentials_rejected' }))
    expect(screen.getByText(added)).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain(paused)
    cleanup()
    await connect(lineLink, false, locale, () => ({ stage: 'chat_in_use' }))
    expect(screen.getByRole('alert').textContent).toContain(inUse)
  })
})
