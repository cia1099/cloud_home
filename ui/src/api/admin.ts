import { api } from './client'

export interface AdminAccount {
  id: string
  username: string
  is_active: boolean
  deleted_at: string | null
  approval_status: 'pending' | 'approved' | 'rejected'
  /** The account has a connected chat. */
  chat_linked: boolean
}

export interface ResetLink {
  url: string
  expires_at: string
  /** The person has a connected chat and was told a link was created (the link itself is never sent). */
  chat_notified: boolean
}

export const listAccounts = (password: string, signal?: AbortSignal) =>
  api<{ items: AdminAccount[] }>('/admin/users', { adminPassword: password, signal }).then((r) => r.items)

export const createResetLink = (password: string, id: string) =>
  api<ResetLink>(`/admin/users/${encodeURIComponent(id)}/reset-link`, { method: 'POST', adminPassword: password })

/** Disconnects the member's chat (their *Approve New Devices* turns off with it); works even when none is linked. */
export const removeChatLink = (password: string, id: string) =>
  api<{ user_id: string; was_linked: boolean }>(`/admin/users/${encodeURIComponent(id)}/chat`, { method: 'DELETE', adminPassword: password })
