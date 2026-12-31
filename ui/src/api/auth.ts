import { api, API_BASE } from './client'

export interface Identity {
  provider: string
  identifier: string
  verified: boolean
  /** Set when Google/Apple manage the identifier: it is read-only here. */
  managed_by: string | null
}

export interface User {
  id: string
  username: string
  email: string | null
  phone: string | null
  /** False for accounts that only sign in through a third party. */
  has_password: boolean
  /** Email, phone and third-party identifiers (never the password). */
  identities: Identity[]
  /** New devices wait for approval in the connected chat. */
  approve_new_devices: boolean
  /** An administrator removed this account's chat link; shown once at sign-in until dismissed. */
  chat_unlinked_by_admin: boolean
}

/** A sign-in that waits for the account's chat to approve this device (HTTP 202 with a `request_id`). */
export interface ApprovalRequest {
  request_id: string
  expires_at: string
  chat_name: string | null
  device_label: string
  ip: string
}

/** `code_required`: approved in the chat, now the 4-digit code shown there must be typed here. */
export type ApprovalStatus = 'pending' | 'code_required' | 'declined' | 'expired' | 'cancelled'

export interface ApprovalState {
  status: ApprovalStatus
  expires_at: string
  /** Code tries left (3 in total). */
  attempts_left: number
}

/** What a sign-in answers: a session, or a request to approve in the chat. */
export type LoginResult = { status: 'signed_in'; user: User } | { status: 'approval_needed'; request: ApprovalRequest }

export interface Credentials {
  identifier: string
  password: string
}

export interface Registration {
  username: string
  password: string
  email?: string
  phone?: string
}

/** `201` signs the user in; `202` means the account waits for the administrator. */
export type RegisterResult = { status: 'signed_in'; user: User } | { status: 'pending_approval' }

/** `GET /health`: true while the box has no account yet (R-128). No answer is false: a welcome is never guessed. */
export async function fetchNeedsFirstAccount(signal?: AbortSignal): Promise<boolean> {
  try {
    const response = await fetch(`${API_BASE}/health`, { credentials: 'same-origin', cache: 'no-store', signal })
    if (!response.ok) return false
    return ((await response.json()) as { needs_first_account?: unknown }).needs_first_account === true
  } catch {
    return false
  }
}

export const fetchMe = (signal?: AbortSignal) => api<User>('/auth/me', { signal })

export async function login(credentials: Credentials): Promise<LoginResult> {
  const result = await api<{ user: User } | ({ status: 'pending_approval' } & ApprovalRequest)>('/auth/login', { method: 'POST', body: credentials })
  return 'user' in result ? { status: 'signed_in', user: result.user } : { status: 'approval_needed', request: result }
}

export const fetchApproval = (id: string, signal?: AbortSignal) => api<ApprovalState>(`/auth/approval/${id}`, { signal })

/** Signs in (and sets the session cookie) when the code is right; `APPROVAL_CODE_WRONG` / `APPROVAL_CODE_LOCKED` otherwise. */
export const submitApprovalCode = (id: string, code: string) =>
  api<{ user: User }>(`/auth/approval/${id}/code`, { method: 'POST', body: { code } }).then((r) => r.user)

export const resendApproval = (id: string) => api<{ ok: true }>(`/auth/approval/${id}/resend`, { method: 'POST' })

export const cancelApproval = (id: string) => api<{ ok: true }>(`/auth/approval/${id}/cancel`, { method: 'POST' })

export async function register(registration: Registration): Promise<RegisterResult> {
  const result = await api<{ status: 'pending_approval' } | { user: User }>('/auth/register', {
    method: 'POST',
    body: registration,
  })
  return 'user' in result ? { status: 'signed_in', user: result.user } : { status: 'pending_approval' }
}

export const dismissChatUnlinkedNotice = () => api<void>('/me/chat/unlinked-notice/dismiss', { method: 'POST' })

export const logout = () => api<void>('/auth/logout', { method: 'POST' })
