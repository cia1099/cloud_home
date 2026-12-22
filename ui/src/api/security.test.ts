import { afterEach, describe, expect, it, vi } from 'vitest'
import { removeChatLink } from './admin'
import { dismissChatUnlinkedNotice, fetchApproval, submitApprovalCode, type User } from './auth'
import { ApiError } from './client'
import { markSessionsSeen } from './devices'
import { errorKey } from './errors'
import { fetchUnlinkStatus, reauth, unlinkIdentity } from './methods'

const user: User = { id: 'u', username: 'Ann', email: null, phone: null, has_password: true, identities: [], approve_new_devices: false, chat_unlinked_by_admin: false }

function respond(status: number, body: unknown): void {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })))
}
const call = () => {
  const [url, init] = vi.mocked(fetch).mock.calls[0]
  return { url, method: init?.method, body: init?.body ? (JSON.parse(init.body as string) as unknown) : undefined }
}

afterEach(() => vi.unstubAllGlobals())

describe('new-device approval code', () => {
  it('reads the status with the tries left', async () => {
    respond(200, { data: { status: 'code_required', expires_at: 'x', attempts_left: 2 } })
    expect((await fetchApproval('r1')).attempts_left).toBe(2)
  })
  it('posts the code and returns the signed-in user', async () => {
    respond(200, { data: { token: 't', expires_at: 'x', user } })
    expect(await submitApprovalCode('r1', '4821')).toEqual(user)
    expect(call()).toEqual({ url: '/api/v1/auth/approval/r1/code', method: 'POST', body: { code: '4821' } })
  })
  it.each(['APPROVAL_CODE_WRONG', 'APPROVAL_CODE_LOCKED'])('keeps %s as an API error the screen can tell apart', async (code) => {
    respond(400, { error: { code, message: 'x' } })
    await expect(submitApprovalCode('r1', '0000')).rejects.toMatchObject({ code })
  })
})

describe('unlinking a sign-in method', () => {
  it('answers done with the updated user on 200', async () => {
    respond(200, { data: user })
    expect(await unlinkIdentity('google')).toEqual({ status: 'done', user })
    expect(call()).toMatchObject({ url: '/api/v1/me/identities/google', method: 'DELETE' })
  })
  it('answers approval_needed on 202', async () => {
    const request = { status: 'pending_approval', request_id: 'q1', expires_at: 'x', chat_name: 'A' }
    respond(202, { data: request })
    expect(await unlinkIdentity('google')).toEqual({ status: 'approval_needed', request })
  })
  it('reports REAUTH_REQUIRED and LAST_SIGN_IN_METHOD as translated errors', async () => {
    respond(403, { error: { code: 'REAUTH_REQUIRED', message: 'x' } })
    const cause = await unlinkIdentity('google').catch((e: unknown) => e)
    expect(cause).toBeInstanceOf(ApiError)
    expect(errorKey(new ApiError(409, 'LAST_SIGN_IN_METHOD', 'x'))).toBe('error.LAST_SIGN_IN_METHOD')
    expect(errorKey(new ApiError(409, 'CHAT_UNAVAILABLE', 'x'))).toBe('error.CHAT_UNAVAILABLE')
  })
  it('polls the request status', async () => {
    respond(200, { data: { status: 'declined', expires_at: 'x' } })
    expect(await fetchUnlinkStatus('q 1')).toBe('declined')
    expect(call().url).toBe('/api/v1/me/identities/unlink-requests/q%201')
  })
  it('re-authenticates with exactly the password or the ID token', async () => {
    respond(200, {})
    await reauth({ password: 'pw' })
    expect(call()).toEqual({ url: '/api/v1/me/reauth', method: 'POST', body: { password: 'pw' } })
    respond(200, {})
    await reauth({ id_token: 'tok' })
    expect(call().body).toEqual({ id_token: 'tok' })
  })
})

describe('chat link notices and sessions', () => {
  it('removes a member’s chat link in one app with the admin password header', async () => {
    respond(200, { data: { user_id: 'u 1', app: 'line', was_linked: true } })
    await removeChatLink('secret', 'u 1', 'line')
    const [url, init] = vi.mocked(fetch).mock.calls[0]
    expect(url).toBe('/api/v1/admin/users/u%201/chat/line')
    expect(init?.method).toBe('DELETE')
    expect((init?.headers as Record<string, string>)['X-Admin-Password']).toBe('secret')
  })
  it('dismisses the notice and marks sessions as seen', async () => {
    respond(200, {})
    await dismissChatUnlinkedNotice()
    expect(call()).toMatchObject({ url: '/api/v1/me/chat/unlinked-notice/dismiss', method: 'POST' })
    respond(200, {})
    await markSessionsSeen()
    expect(call()).toMatchObject({ url: '/api/v1/me/sessions/seen', method: 'POST' })
  })
})
