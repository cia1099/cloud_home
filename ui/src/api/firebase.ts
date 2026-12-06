import { api } from './client'
import type { RegisterResult, User } from './auth'

export type ProviderStatus = 'off' | 'available' | 'unavailable'

/** Whether "Continue with Google" can be offered: `off` hides it, `unavailable` shows it disabled. */
export async function fetchProviders(signal?: AbortSignal): Promise<ProviderStatus> {
  const result = await api<{ status: ProviderStatus; providers: string[] }>('/auth/providers', { signal })
  return result.providers.includes('google') ? result.status : 'off'
}

export interface FirebaseConfig {
  project_id: string
  api_key: string
  auth_domain: string
  app_id: string
}

export const fetchFirebaseConfig = () => api<FirebaseConfig>('/auth/firebase/config')

/** `200` signs the user in; `202` means the new account waits for the administrator. */
export async function firebaseLogin(idToken: string): Promise<RegisterResult> {
  const result = await api<{ status: 'pending_approval' } | { user: User }>('/auth/firebase/login', {
    method: 'POST',
    body: { id_token: idToken },
  })
  return 'user' in result ? { status: 'signed_in', user: result.user } : { status: 'pending_approval' }
}
