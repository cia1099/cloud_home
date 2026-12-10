import { api } from './client'
import type { ApprovalRequest, LoginResult, User } from './auth'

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

/** `200` signs the user in; `202` waits for the administrator (new account) or for the chat (new device, has a `request_id`). */
export async function firebaseLogin(idToken: string): Promise<LoginResult | { status: 'pending_approval' }> {
  const result = await api<{ user: User } | { status: 'pending_approval'; request_id?: undefined } | ({ status: 'pending_approval' } & ApprovalRequest)>('/auth/firebase/login', {
    method: 'POST',
    body: { id_token: idToken },
  })
  if ('user' in result) return { status: 'signed_in', user: result.user }
  if (result.request_id === undefined) return { status: 'pending_approval' }
  return { status: 'approval_needed', request: result }
}
