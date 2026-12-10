import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AdminAccount } from '../api/admin'
import { createResetLink } from '../api/admin'
import { ApiError } from '../api/client'
import { errorKey } from '../api/errors'
import { checkResetLink, requestReset, resetPassword } from '../api/reset'
import { lifetime, resetBlockedReason } from './resetLink'

const account = (approval_status: AdminAccount['approval_status']): AdminAccount => ({ id: 'u1', username: 'Ben', is_active: true, deleted_at: null, approval_status, chat_linked: false })

function respond(status: number, body: unknown): void {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })))
}

afterEach(() => vi.unstubAllGlobals())

describe('resetBlockedReason', () => {
  it('gives a reason for pending and rejected accounts only', () => {
    expect(resetBlockedReason(account('approved'))).toBeNull()
    expect(resetBlockedReason(account('pending'))).toBe('admin.acct.no_pending')
    expect(resetBlockedReason(account('rejected'))).toBe('admin.acct.no_rejected')
  })
})

describe('lifetime', () => {
  const now = Date.parse('2026-12-08T10:00:00Z')
  it('reads whole hours and minutes', () => {
    expect(lifetime('2026-12-08T11:00:00Z', now)).toEqual({ value: 1, unit: 'hour' })
    expect(lifetime('2026-12-08T10:15:00Z', now)).toEqual({ value: 15, unit: 'minute' })
    expect(lifetime('2026-12-08T10:00:05Z', now)).toEqual({ value: 1, unit: 'minute' })
  })
})

describe('reset requests', () => {
  it('sends the identifier, and an encoded token in the path', async () => {
    respond(200, { data: { ok: true } })
    await requestReset('ann@example.com')
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe('/api/v1/auth/forgot')
    expect(JSON.parse(vi.mocked(fetch).mock.calls[0][1]?.body as string)).toEqual({ identifier: 'ann@example.com' })

    respond(200, { data: { valid: true, expires_at: 'x' } })
    await checkResetLink('a/b')
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe('/api/v1/auth/reset/a%2Fb/check')

    respond(200, { data: { ok: true } })
    await resetPassword('tok', 'longenough')
    expect(JSON.parse(vi.mocked(fetch).mock.calls[0][1]?.body as string)).toEqual({ token: 'tok', new_password: 'longenough' })
  })

  it('sends the admin password in the header, not the cookie alone', async () => {
    respond(200, { data: { url: 'u', expires_at: 'x', chat_notified: false } })
    await createResetLink('secret', 'u 1')
    const [url, init] = vi.mocked(fetch).mock.calls[0]
    expect(url).toBe('/api/v1/admin/users/u%201/reset-link')
    expect((init?.headers as Record<string, string>)['X-Admin-Password']).toBe('secret')
  })

  it.each(['RATE_LIMITED', 'RESET_LINK_INVALID', 'ACCOUNT_NOT_ACTIVE', 'NO_PASSWORD'])('translates the %s error', (code) => {
    expect(errorKey(new ApiError(409, code, 'x'))).toBe(`error.${code}`)
  })
})
