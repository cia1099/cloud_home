// @vitest-environment happy-dom
import { act, cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Providers } from '../update/testHarness'
import { makeHarness } from '../update/testSupport'
import { DevicesPage } from './DevicesPage'

const sessions = { items: [{ id: 's1', device_label: 'Safari on macOS', device_kind: 'computer', ip: '192.168.1.2', auth_method: 'password', created_at: '2026-12-01T10:00:00Z', last_seen_at: '2026-12-01T10:00:00Z', is_current: true, is_new: false }] }
const chat = { apps: [{ app: 'telegram', enabled: true, linked: true }], all_unreachable: false }
const ok = (data: unknown) => new Response(JSON.stringify({ data }))
const fail = (status: number, code: string) => new Response(JSON.stringify({ error: { code, message: 'x' } }), { status })

/** The box: `drive` says whether it has its drive, `chatStatus` fails the chat apps alone. */
let drive = true
let chatFails = false

beforeEach(() => {
  drive = true
  chatFails = false
  vi.useFakeTimers()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (!drive) return fail(503, 'DRIVE_UNAVAILABLE')
      if (url.endsWith('/me/chat')) return chatFails ? fail(500, 'INTERNAL') : ok(chat)
      if (url.endsWith('/me/sessions')) return ok(sessions)
      return ok({ ok: true, id: 'u1' })
    }),
  )
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const show = async () => {
  render(
    <MemoryRouter>
      <Providers harness={makeHarness()}>
        <DevicesPage />
      </Providers>
    </MemoryRouter>,
  )
  await pass(0)
}
const claimsNoChat = () => /Without a connected chat|Connect a chat app first/.test(document.body.textContent)

it('says nothing about the chat apps while the drive is gone and shows the linked one with the sessions once it is back', async () => {
  drive = false
  await show()
  expect(screen.getByRole('button', { name: 'Try Again' })).toBeTruthy()
  expect(screen.queryByRole('switch')).toBeNull()
  expect(claimsNoChat()).toBe(false)
  drive = true
  await pass(5000)
  expect(screen.getByText('Safari on macOS')).toBeTruthy()
  expect(screen.getByRole('switch')).toHaveProperty('disabled', false)
  expect(screen.getByText('New sign-ins are sent to your chat.')).toBeTruthy()
  expect(claimsNoChat()).toBe(false)
})

it('leaves the group out when the chat apps cannot be read', async () => {
  chatFails = true
  await show()
  expect(screen.getByText('Safari on macOS')).toBeTruthy()
  expect(screen.queryByRole('switch')).toBeNull()
  expect(claimsNoChat()).toBe(false)
})
