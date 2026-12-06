import type { FirebaseConfig } from '../api/firebase'

/** Thrown when the person closes the Google window; not an error worth a message. */
export class PopupClosed extends Error {}

/**
 * Opens the Google popup and returns a Firebase ID token. The SDK (auth modules only) is fetched on
 * first use, so the password sign-in path never pays for it.
 */
export async function googleIdToken(config: FirebaseConfig): Promise<string> {
  const [{ initializeApp, getApps, getApp }, { getAuth, GoogleAuthProvider, signInWithPopup }] = await Promise.all([
    import('firebase/app'),
    import('firebase/auth'),
  ])
  const app = getApps().length > 0 ? getApp() : initializeApp({ projectId: config.project_id, apiKey: config.api_key, authDomain: config.auth_domain, appId: config.app_id })
  try {
    const credential = await signInWithPopup(getAuth(app), new GoogleAuthProvider())
    return await credential.user.getIdToken()
  } catch (cause) {
    const code = (cause as { code?: unknown } | null)?.code
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') throw new PopupClosed()
    throw cause
  }
}
