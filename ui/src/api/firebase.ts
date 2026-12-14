import { api, ApiError } from './client'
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

type FirebaseResult = { user: User } | { status: 'pending_approval'; request_id?: undefined } | ({ status: 'pending_approval' } & ApprovalRequest)

function outcomeOf(result: FirebaseResult): LoginResult | { status: 'pending_approval' } {
  if ('user' in result) return { status: 'signed_in', user: result.user }
  if (result.request_id === undefined) return { status: 'pending_approval' }
  return { status: 'approval_needed', request: result }
}

/** `200` signs the user in; `202` waits for the administrator (new account) or for the chat (new device, has a `request_id`). */
export async function firebaseLogin(idToken: string): Promise<LoginResult | { status: 'pending_approval' }> {
  return outcomeOf(await api<FirebaseResult>('/auth/firebase/login', { method: 'POST', body: { id_token: idToken } }))
}

/** The proof of a Google identity that matches an existing account whose email is not verified yet: nothing is linked until the password is confirmed. */
export interface LinkProof {
  token: string
  email: string
}

/** The link proof carried by a login `409 OAUTH_EMAIL_UNVERIFIED_LINK`, or `null` for any other error. */
export function linkProofOf(error: unknown): LinkProof | null {
  if (!(error instanceof ApiError) || error.code !== 'OAUTH_EMAIL_UNVERIFIED_LINK') return null
  const { link_token: token, email } = error.extra
  return typeof token === 'string' && typeof email === 'string' ? { token, email } : null
}

/** Links Google to the account after its password is confirmed; answers like `firebaseLogin`. A wrong password is a `401` (`keepSession`: it must not read as an ended session). */
export async function firebaseLinkConfirm(token: string, password: string): Promise<LoginResult | { status: 'pending_approval' }> {
  return outcomeOf(await api<FirebaseResult>('/auth/firebase/link-confirm', { method: 'POST', body: { link_token: token, password }, keepSession: true }))
}
