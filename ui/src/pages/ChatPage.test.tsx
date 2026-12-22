// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ChatStatus } from '../api/chat'
import type { Locale } from '../i18n/locale'
import { Providers } from '../update/testHarness'
import { makeHarness, stubDialog } from '../update/testSupport'
import { ChatPage } from './ChatPage'

const linked = (unreachable: boolean): ChatStatus => ({ configured: true, linked: true, chat_name: 'M*** L**', linked_at: '2026-12-01T10:00:00Z', unreachable })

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

afterEach(() => {
  cleanup()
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
