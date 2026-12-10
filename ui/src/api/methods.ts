import { api } from './client'
import type { User } from './auth'

/** An unlink that waits for Approve in the account's linked chat. */
export interface UnlinkRequest {
  request_id: string
  expires_at: string
  chat_name: string | null
}

export type UnlinkStatus = 'pending' | 'done' | 'declined' | 'expired' | 'failed'

/** `200` removed the method; `202` waits for the chat; `403 REAUTH_REQUIRED` needs `reauth` first. */
export type UnlinkResult = { status: 'done'; user: User } | { status: 'approval_needed'; request: UnlinkRequest }

export async function unlinkIdentity(provider: string): Promise<UnlinkResult> {
  const result = await api<User | ({ status: 'pending_approval' } & UnlinkRequest)>(`/me/identities/${encodeURIComponent(provider)}`, { method: 'DELETE', keepSession: true })
  return 'status' in result ? { status: 'approval_needed', request: result } : { status: 'done', user: result }
}

export const fetchUnlinkStatus = (id: string, signal?: AbortSignal) =>
  api<{ status: UnlinkStatus; expires_at: string }>(`/me/identities/unlink-requests/${encodeURIComponent(id)}`, { signal }).then((r) => r.status)

/** Confirms the person again with the password or a Google ID token (exactly one); a wrong secret is `401`, which must not end the session. */
export const reauth = (proof: { password: string } | { id_token: string }) => api<void>('/me/reauth', { method: 'POST', body: proof, keepSession: true })
