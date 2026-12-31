import { ApiError } from '../api/client'
import { errorKey } from '../api/errors'
import type { FirebaseConfig } from '../api/firebase'
import type { MessageKey } from '../i18n/messages/en'

/** Thrown when the person closes the Google window; not an error worth a message. */
export class PopupClosed extends Error {}

/** The Firebase SDK error codes we explain; any other `auth/` code is shown as it is. */
const FAILURES: Record<string, MessageKey> = {
  'auth/unauthorized-domain': 'oauth.err.unauthorized_domain',
  'auth/operation-not-supported-in-this-environment': 'oauth.err.unsupported',
  'auth/popup-blocked': 'oauth.err.popup_blocked',
  'auth/operation-not-allowed': 'oauth.err.not_allowed',
  'auth/invalid-api-key': 'oauth.err.bad_config',
  'auth/invalid-app-credential': 'oauth.err.bad_config',
  'auth/configuration-not-found': 'oauth.err.bad_config',
  'auth/internal-error': 'oauth.err.bad_config',
  'auth/network-request-failed': 'oauth.err.network',
}

/** Message and parameters for a Firebase SDK error, or `null` when `cause` is not one (it has no `auth/` code). */
export function firebaseFailure(cause: unknown, host: string): { key: MessageKey; params: Record<string, string> } | null {
  const code = (cause as { code?: unknown } | null)?.code
  if (typeof code !== 'string' || !code.startsWith('auth/')) return null
  return { key: FAILURES[code] ?? 'oauth.err.other', params: { host, code } }
}

/**
 * Fetches the SDK (auth modules only, on first use: the password sign-in path never pays for it) and returns what opens
 * the Google popup and answers a Firebase ID token. Loading ahead lets the popup open straight from a click, which
 * browsers ask for. `choose` lets the person pick the account even when only one is signed in to Google.
 */
export async function loadGoogle(config: FirebaseConfig, { choose = false } = {}): Promise<() => Promise<string>> {
  const [{ initializeApp, getApps, getApp }, { initializeAuth, inMemoryPersistence, browserPopupRedirectResolver, GoogleAuthProvider, signInWithPopup, signOut }] = await Promise.all([
    import('firebase/app'),
    import('firebase/auth'),
  ])
  const app = getApps().length > 0 ? getApp() : initializeApp({ projectId: config.project_id, apiKey: config.api_key, authDomain: config.auth_domain, appId: config.app_id })
  // The box keeps the session: the Google user and its tokens are needed for one ID token and never stored in the browser.
  const auth = initializeAuth(app, { persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver })
  const provider = new GoogleAuthProvider()
  if (choose) provider.setCustomParameters({ prompt: 'select_account' })
  return async () => {
    try {
      const credential = await signInWithPopup(auth, provider)
      const token = await credential.user.getIdToken()
      await signOut(auth)
      return token
    } catch (cause) {
      const code = (cause as { code?: unknown } | null)?.code
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') throw new PopupClosed()
      throw cause
    }
  }
}

/** Deletes the Google user and tokens that the Firebase SDK stored in this browser before it was told to keep nothing. */
export function forgetStoredGoogleUser(): void {
  try {
    indexedDB.deleteDatabase('firebaseLocalStorageDb')
    for (const storage of [localStorage, sessionStorage]) {
      for (const key of Object.keys(storage)) if (key.startsWith('firebase:')) storage.removeItem(key)
    }
  } catch {
    // Storage blocked: then nothing was stored either.
  }
}

/** Opens the Google popup at once (loading the SDK first) and returns a Firebase ID token. */
export async function googleIdToken(config: FirebaseConfig, options?: { choose?: boolean }): Promise<string> {
  return (await loadGoogle(config, options))()
}

/** What a refused proof of a Google sign-in means (first password, unlinking). */
export function googleProofFailure(cause: unknown, host: string): { key: MessageKey; params?: Record<string, string> } {
  if (cause instanceof ApiError) {
    if (cause.code === 'GOOGLE_ACCOUNT_MISMATCH') return { key: 'error.GOOGLE_ACCOUNT_MISMATCH' }
    if (cause.code === 'REAUTH_REQUIRED') return { key: 'methods.reauth.google_old' }
    if (cause.status === 401) return { key: 'methods.reauth.google_failed' }
    if (cause.status === 404 || cause.code === 'SIGNIN_UNAVAILABLE') return { key: 'methods.reauth.google_off' }
  }
  const firebase = firebaseFailure(cause, host)
  if (!firebase) return { key: errorKey(cause) }
  // Not `oauth.err.other`, which advises to use the password.
  return firebase.key === 'oauth.err.other' ? { key: 'methods.reauth.google_failed' } : firebase
}

/** What a failed `link-confirm` means for the dialog: a wrong password stays for another try, anything else ends it with that message. */
export function linkConfirmFailure(cause: unknown): { retry: true } | { retry: false; key: MessageKey } {
  if (cause instanceof ApiError && cause.status === 401) return { retry: true }
  return { retry: false, key: errorKey(cause) }
}
