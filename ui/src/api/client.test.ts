import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError, onAccountChanged, setApiAccount, setApiLanguage, setUnauthorizedHandler } from './client'
import { errorKey } from './errors'

function respond(status: number, body: unknown): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(body === undefined ? null : JSON.stringify(body), { status })),
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
  setUnauthorizedHandler(undefined)
})

describe('api', () => {
  it('sends the UI language, not the browser\'s, as Accept-Language', async () => {
    respond(200, { data: null })
    setApiLanguage('zh-Hant')
    await api('/photos/places')
    expect(new Headers(vi.mocked(fetch).mock.calls[0][1]?.headers).get('Accept-Language')).toBe('zh-Hant')
    setApiLanguage('en')
  })

  it('requests a relative /api/v1 URL with same-origin credentials and unwraps data', async () => {
    respond(200, { data: { ok: 1 } })
    await expect(api('/auth/me')).resolves.toEqual({ ok: 1 })
    const [url, init] = vi.mocked(fetch).mock.calls[0]
    expect(url).toBe('/api/v1/auth/me')
    expect(init?.credentials).toBe('same-origin')
  })

  it('sends JSON bodies', async () => {
    respond(200, { data: null })
    await api('/auth/login', { method: 'POST', body: { a: 1 } })
    const init = vi.mocked(fetch).mock.calls[0][1]
    expect(init?.method).toBe('POST')
    expect(init?.body).toBe('{"a":1}')
    expect(init?.headers).toEqual({ 'Accept-Language': 'en', 'Content-Type': 'application/json' })
  })

  it('turns the error envelope into an ApiError', async () => {
    respond(403, { error: { code: 'ACCOUNT_PENDING', message: 'pending' } })
    await expect(api('/auth/login')).rejects.toMatchObject({ status: 403, code: 'ACCOUNT_PENDING' })
  })

  it('uses UNKNOWN when the error body is not an envelope', async () => {
    respond(502, undefined)
    await expect(api('/x')).rejects.toMatchObject({ status: 502, code: 'UNKNOWN' })
  })

  it('reports an unreachable server as NETWORK', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(api('/x')).rejects.toMatchObject({ status: 0, code: 'NETWORK' })
  })

  it('calls the unauthorized handler on 401', async () => {
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    respond(401, { error: { code: 'UNAUTHORIZED', message: 'no' } })
    await expect(api('/files')).rejects.toBeInstanceOf(ApiError)
    expect(handler).toHaveBeenCalledOnce()
  })
})

describe('errorKey', () => {
  it('maps known codes and falls back for unknown ones', () => {
    expect(errorKey(new ApiError(429, 'REGISTRATION_BUSY', ''))).toBe('error.REGISTRATION_BUSY')
    expect(errorKey(new ApiError(0, 'NETWORK', ''))).toBe('error.NETWORK')
    expect(errorKey(new ApiError(409, 'SOMETHING_NEW', ''))).toBe('error.UNKNOWN')
    expect(errorKey(new Error('boom'))).toBe('error.UNKNOWN')
  })
})

describe('the account of the tab', () => {
  const headers = () => new Headers(vi.mocked(fetch).mock.lastCall?.[1]?.headers)

  it('is named once known, and not while signed out', async () => {
    respond(200, { data: null })
    await api('/auth/login', { method: 'POST', body: {} })
    expect(headers().has('X-Account-Id')).toBe(false)
    setApiAccount('u1')
    await api('/files')
    expect(headers().get('X-Account-Id')).toBe('u1')
    setApiAccount(null)
    await api('/auth/register', { method: 'POST', body: {} })
    expect(headers().has('X-Account-Id')).toBe(false)
  })

  it('once the box says it changed, tells the app once and sends nothing more, signed out or not', async () => {
    respond(409, { error: { code: 'ACCOUNT_CHANGED', message: 'x' } })
    const changed = vi.fn()
    const stop = onAccountChanged(changed)
    setApiAccount('u1')
    await expect(api('/files')).rejects.toMatchObject({ code: 'ACCOUNT_CHANGED' })
    await expect(api('/files')).rejects.toMatchObject({ code: 'ACCOUNT_CHANGED' })
    setApiAccount(null)
    await expect(api('/files')).rejects.toMatchObject({ code: 'ACCOUNT_CHANGED' })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(changed).toHaveBeenCalledTimes(1)
    setApiAccount('u2') // a new sign-in starts over
    stop()
  })
})
