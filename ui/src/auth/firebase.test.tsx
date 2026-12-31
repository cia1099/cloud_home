import { renderToStaticMarkup } from 'react-dom/server'
import { translate } from '../i18n/locale'
import { I18nContext } from '../i18n/useI18n'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/client'
import { errorKey } from '../api/errors'
import { fetchFirebaseConfig, fetchProviders, firebaseLinkConfirm, firebaseLogin, linkProofOf } from '../api/firebase'
import { en } from '../i18n/messages/en'
import { zhHans } from '../i18n/messages/zh-Hans'
import { zhHant } from '../i18n/messages/zh-Hant'
import { LinkConfirmDialog } from './LinkConfirmDialog'
import { firebaseFailure, forgetStoredGoogleUser, googleIdToken, linkConfirmFailure, PopupClosed } from './googleSignIn'

const sdk = vi.hoisted(() => ({
  initializeApp: vi.fn(() => ({ name: 'app' })),
  getApps: vi.fn(() => [] as unknown[]),
  getApp: vi.fn(() => ({ name: 'app' })),
  initializeAuth: vi.fn(() => ({ auth: true })),
  signInWithPopup: vi.fn(),
  signOut: vi.fn(),
}))

vi.mock('firebase/app', () => ({ initializeApp: sdk.initializeApp, getApps: sdk.getApps, getApp: sdk.getApp }))
vi.mock('firebase/auth', () => ({
  initializeAuth: sdk.initializeAuth,
  inMemoryPersistence: 'memory',
  browserPopupRedirectResolver: 'popup',
  GoogleAuthProvider: class {},
  signInWithPopup: sdk.signInWithPopup,
  signOut: sdk.signOut,
}))

function respond(status: number, body: unknown): void {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })))
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const config = { project_id: 'p', api_key: 'k', auth_domain: 'p.firebaseapp.com', app_id: 'a' }

describe('fetchProviders', () => {
  it('passes the three statuses through when Google is listed', async () => {
    for (const status of ['off', 'available', 'unavailable'] as const) {
      respond(200, { data: { status, providers: ['google'] } })
      await expect(fetchProviders()).resolves.toBe(status)
    }
  })

  it('hides the button when Google is not listed', async () => {
    respond(200, { data: { status: 'available', providers: [] } })
    await expect(fetchProviders()).resolves.toBe('off')
  })
})

describe('config and login', () => {
  it('reads the web config', async () => {
    respond(200, { data: config })
    await expect(fetchFirebaseConfig()).resolves.toEqual(config)
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toBe('/api/v1/auth/firebase/config')
  })

  it('posts the id token; 202 is pending approval and 200 is signed in', async () => {
    respond(202, { data: { status: 'pending_approval' } })
    await expect(firebaseLogin('tok')).resolves.toEqual({ status: 'pending_approval' })
    respond(200, { data: { user: { id: 'u' } } })
    await expect(firebaseLogin('tok')).resolves.toMatchObject({ status: 'signed_in' })
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toBe('/api/v1/auth/firebase/login')
    expect(JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body))).toEqual({ id_token: 'tok' })
  })

  it('localizes SIGNIN_UNAVAILABLE', async () => {
    respond(503, { error: { code: 'SIGNIN_UNAVAILABLE', message: 'x' } })
    const error = await firebaseLogin('tok').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(errorKey(error)).toBe('error.SIGNIN_UNAVAILABLE')
  })
})

describe('what earlier versions left in the browser', () => {
  const storage = (...keys: string[]) => {
    const kept: Record<string, unknown> = Object.fromEntries(keys.map((key) => [key, '{}']))
    Object.defineProperty(kept, 'removeItem', { value: (key: string) => void delete kept[key] })
    return kept
  }

  it('is deleted: the database and the Firebase keys, nothing else', () => {
    const local = storage('firebase:authUser:k:[DEFAULT]', 'ch.mode')
    const tab = storage('firebase:pendingRedirect:k:[DEFAULT]', 'cloud_home.updated_to')
    const deleteDatabase = vi.fn()
    vi.stubGlobal('indexedDB', { deleteDatabase })
    vi.stubGlobal('localStorage', local)
    vi.stubGlobal('sessionStorage', tab)
    forgetStoredGoogleUser()
    expect(deleteDatabase).toHaveBeenCalledWith('firebaseLocalStorageDb')
    expect(Object.keys(local)).toEqual(['ch.mode'])
    expect(Object.keys(tab)).toEqual(['cloud_home.updated_to'])
  })
})

describe('googleIdToken', () => {
  it('initializes the app from the server config and returns the ID token', async () => {
    sdk.signInWithPopup.mockResolvedValue({ user: { getIdToken: async () => 'id-token' } })
    await expect(googleIdToken(config)).resolves.toBe('id-token')
    expect(sdk.initializeApp).toHaveBeenCalledWith({ projectId: 'p', apiKey: 'k', authDomain: 'p.firebaseapp.com', appId: 'a' })
  })

  it('keeps the Google user in memory only, and drops it once the token is read', async () => {
    const order: string[] = []
    sdk.signInWithPopup.mockResolvedValue({ user: { getIdToken: async () => (order.push('token'), 't') } })
    sdk.signOut.mockImplementation(async () => void order.push('sign out'))
    await googleIdToken(config)
    expect(sdk.initializeAuth).toHaveBeenCalledWith({ name: 'app' }, { persistence: 'memory', popupRedirectResolver: 'popup' })
    expect(order).toEqual(['token', 'sign out'])
  })

  it('reuses an existing app', async () => {
    sdk.getApps.mockReturnValueOnce([{}])
    sdk.signInWithPopup.mockResolvedValue({ user: { getIdToken: async () => 't' } })
    await googleIdToken(config)
    expect(sdk.initializeApp).not.toHaveBeenCalled()
  })

  it('turns a closed popup into PopupClosed and rethrows anything else', async () => {
    sdk.signInWithPopup.mockRejectedValueOnce({ code: 'auth/popup-closed-by-user' })
    await expect(googleIdToken(config)).rejects.toBeInstanceOf(PopupClosed)
    const boom = new Error('boom')
    sdk.signInWithPopup.mockRejectedValueOnce(boom)
    await expect(googleIdToken(config)).rejects.toBe(boom)
  })
})

describe('firebaseFailure', () => {
  it('explains the console setting for each known code and names the host', () => {
    expect(firebaseFailure({ code: 'auth/unauthorized-domain' }, '192.168.1.20')).toEqual({ key: 'oauth.err.unauthorized_domain', params: { host: '192.168.1.20', code: 'auth/unauthorized-domain' } })
    expect(firebaseFailure({ code: 'auth/operation-not-supported-in-this-environment' }, 'h')?.key).toBe('oauth.err.unsupported')
    expect(firebaseFailure({ code: 'auth/popup-blocked' }, 'h')?.key).toBe('oauth.err.popup_blocked')
    expect(firebaseFailure({ code: 'auth/operation-not-allowed' }, 'h')?.key).toBe('oauth.err.not_allowed')
    expect(firebaseFailure({ code: 'auth/invalid-api-key' }, 'h')?.key).toBe('oauth.err.bad_config')
    expect(firebaseFailure({ code: 'auth/network-request-failed' }, 'h')?.key).toBe('oauth.err.network')
  })

  it('shows the code for an unknown Firebase error and ignores other errors', () => {
    expect(firebaseFailure({ code: 'auth/something-new' }, 'h')).toMatchObject({ key: 'oauth.err.other', params: { code: 'auth/something-new' } })
    expect(firebaseFailure(new ApiError(503, 'SIGNIN_UNAVAILABLE', 'x'), 'h')).toBeNull()
    expect(firebaseFailure(new Error('x'), 'h')).toBeNull()
  })
})

describe('Firebase sign-in error texts (R-101)', () => {
  const catalogs = { en, 'zh-Hans': zhHans, 'zh-Hant': zhHant } as Record<string, Record<string, string>>
  const refusesIp = /bare IP|does not accept|纯 IP|不接受|單純的 IP|\.local|https/i
  for (const [locale, messages] of Object.entries(catalogs)) {
    it(`${locale}: keeps the host, names the project domain, claims no IP refusal`, () => {
      const unauthorized = messages['oauth.err.unauthorized_domain']
      expect(unauthorized).toContain('{host}')
      expect(unauthorized).toContain('<project>.firebaseapp.com')
      expect(unauthorized).not.toMatch(refusesIp)
      const unsupported = messages['oauth.err.unsupported']
      expect(unsupported).toContain('<project>.firebaseapp.com')
      expect(unsupported).not.toMatch(refusesIp)
    })
  }

  it('states exact host without port, a few minutes, private window', () => {
    expect(en['oauth.err.unauthorized_domain']).toMatch(/exactly the host.*without the port.*few minutes.*private window/)
    expect(zhHans['oauth.err.unauthorized_domain']).toMatch(/不带端口.*几分钟.*隐私窗口/)
    expect(zhHant['oauth.err.unauthorized_domain']).toMatch(/不含連接埠.*幾分鐘.*無痕視窗/)
  })
})

describe('password-confirmed link (R-093)', () => {
  const unverified = { error: { code: 'OAUTH_EMAIL_UNVERIFIED_LINK', message: 'x', link_token: 'abc', expires_at: '2030-01-01T00:00:00Z', email: 'dad@gmail.com' } }
  const failure = (status: number, code: string) => firebaseLinkConfirm('abc', 'pw').catch((e: unknown) => e).then((e) => ({ status, e, code }))

  it('login 409 carries the proof; any other error carries none', async () => {
    respond(409, unverified)
    const error = await firebaseLogin('tok').catch((e: unknown) => e)
    expect(linkProofOf(error)).toEqual({ token: 'abc', email: 'dad@gmail.com' })
    expect(linkProofOf(new ApiError(409, 'OAUTH_EMAIL_UNVERIFIED_LINK', 'x'))).toBeNull()
    expect(linkProofOf(new ApiError(409, 'OAUTH_ACCOUNT_ALREADY_LINKED', 'x', { link_token: 't', email: 'e' }))).toBeNull()
  })

  it('success: posts token and password and signs in', async () => {
    respond(200, { data: { user: { id: 'u' } } })
    await expect(firebaseLinkConfirm('abc', 'pw')).resolves.toMatchObject({ status: 'signed_in' })
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toBe('/api/v1/auth/firebase/link-confirm')
    expect(JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body))).toEqual({ link_token: 'abc', password: 'pw' })
  })

  it('pending approval (202) is handled like the Google login', async () => {
    respond(202, { data: { status: 'pending_approval' } })
    await expect(firebaseLinkConfirm('abc', 'pw')).resolves.toEqual({ status: 'pending_approval' })
  })

  it('wrong password (401) lets the user retry and does not end the session', async () => {
    const ended = vi.fn()
    const { setUnauthorizedHandler } = await import('../api/client')
    setUnauthorizedHandler(ended)
    respond(401, { error: { code: 'UNAUTHORIZED', message: 'x' } })
    const { e } = await failure(401, 'UNAUTHORIZED')
    expect(linkConfirmFailure(e)).toEqual({ retry: true })
    expect(ended).not.toHaveBeenCalled()
    setUnauthorizedHandler(undefined)
  })

  it('an expired or used proof ends the dialog with its message in every language', async () => {
    respond(409, { error: { code: 'LINK_PROOF_INVALID', message: 'x' } })
    const { e } = await failure(409, 'LINK_PROOF_INVALID')
    expect(linkConfirmFailure(e)).toEqual({ retry: false, key: 'error.LINK_PROOF_INVALID' })
    for (const messages of [en, zhHans, zhHant] as Record<string, string>[]) expect(messages['error.LINK_PROOF_INVALID']).toBeTruthy()
  })

  it('pending / rejected / already-linked accounts end the dialog with the translated error', () => {
    for (const code of ['ACCOUNT_PENDING', 'ACCOUNT_REJECTED', 'OAUTH_ACCOUNT_ALREADY_LINKED', 'OAUTH_PROVIDER_ALREADY_LINKED']) {
      expect(linkConfirmFailure(new ApiError(code.startsWith('ACCOUNT') ? 403 : 409, code, 'x'))).toEqual({ retry: false, key: `error.${code}` })
    }
  })

  it('the dialog names the email, offers Link and Cancel, and sends nothing until Link', () => {
    const onConfirm = vi.fn()
    const html = renderToStaticMarkup(
      <I18nContext value={{ locale: 'en', setLocale: () => undefined, t: (key, params) => translate('en', key, params), bytes: String, date: String, shortDate: String, tn: (base) => base }}>
        <LinkConfirmDialog proof={{ token: 'abc', email: 'dad@gmail.com' }} onConfirm={onConfirm} onFail={() => undefined} onClose={() => undefined} />
      </I18nContext>,
    )
    expect(html).toContain('dad@gmail.com')
    expect(html).toContain('>Cancel<')
    expect(html).toContain('>Link<')
    expect(html).toMatch(/type="submit"[^>]*disabled/)
    expect(onConfirm).not.toHaveBeenCalled()
  })
})
