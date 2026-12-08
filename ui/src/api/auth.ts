import { api } from './client'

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
}

/** A sign-in that waits for the account's chat to approve this device (HTTP 202 with a `request_id`). */
export interface ApprovalRequest {
  request_id: string
  expires_at: string
  chat_name: string | null
  device_label: string
  ip: string
}

export type ApprovalStatus = 'pending' | 'approved' | 'declined' | 'expired' | 'cancelled'

/** The first read after `approved` also sets the session cookie. */
export interface ApprovalState {
  status: ApprovalStatus
  user: User | null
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

export const fetchMe = (signal?: AbortSignal) => api<User>('/auth/me', { signal })

export async function login(credentials: Credentials): Promise<LoginResult> {
  const result = await api<{ user: User } | ({ status: 'pending_approval' } & ApprovalRequest)>('/auth/login', { method: 'POST', body: credentials })
  return 'user' in result ? { status: 'signed_in', user: result.user } : { status: 'approval_needed', request: result }
}

export const fetchApproval = (id: string, signal?: AbortSignal) => api<ApprovalState>(`/auth/approval/${id}`, { signal })

export const resendApproval = (id: string) => api<{ ok: true }>(`/auth/approval/${id}/resend`, { method: 'POST' })

export const cancelApproval = (id: string) => api<{ ok: true }>(`/auth/approval/${id}/cancel`, { method: 'POST' })

export async function register(registration: Registration): Promise<RegisterResult> {
  const result = await api<{ status: 'pending_approval' } | { user: User }>('/auth/register', {
    method: 'POST',
    body: registration,
  })
  return 'user' in result ? { status: 'signed_in', user: result.user } : { status: 'pending_approval' }
}

export const logout = () => api<void>('/auth/logout', { method: 'POST' })
