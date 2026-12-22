// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminChat, AdminChatState } from '../api/admin'
import type { Locale } from '../i18n/locale'
import { ChatGroup, TELEGRAM_GUIDE_URL } from './ChatGroup'
import { Providers } from './testHarness'
import { makeHarness, stubDialog } from './testSupport'

const chat = (state: AdminChatState, over: Partial<AdminChat> = {}): AdminChat => ({
  provider: 'telegram',
  connected: state === 'ok',
  state,
  state_since: state === 'ok' || state === 'off' ? null : '2026-12-20T08:30:00Z',
  admins: [
    { id: 'a1', label: 'Mei', paired_at: '2026-12-01T10:00:00Z', unreachable: false },
    { id: 'a2', label: 'Ming', paired_at: '2026-12-02T10:00:00Z', unreachable: true },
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
    expect(screen.queryByRole('link')).toBeNull()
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
    expect(screen.getByText('Ming').parentElement?.textContent).toContain('Chat unreachable')
    expect(screen.getByText(/send it any message/)).toBeTruthy()
  })

  it('no unreachable admin: no explanation line', async () => {
    await show(chat('ok', { admins: [{ id: 'a1', label: 'Mei', paired_at: '2026-12-01T10:00:00Z', unreachable: false }] }))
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
