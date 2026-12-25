import { ApiError, api } from './client'
import type { ChatApp, ChatAppState } from './chat'

export interface AdminIdentity {
  provider: string
  identifier: string
}

export interface AdminChatLink {
  app: ChatApp
  unreachable: boolean
}

export interface AdminAccount {
  id: string
  username: string
  is_active: boolean
  /** Set once the account was deleted (soft delete: it can be restored). */
  deleted_at: string | null
  created_at: string
  approval_status: 'pending' | 'approved' | 'rejected'
  approval_decided_at: string | null
  /** One entry per chat app the person linked, including apps the box has turned off. `unreachable`: the box cannot message that chat (they blocked or deleted the bot) until they message it again. */
  chat_links: AdminChatLink[]
  /** Bytes of files in use (0 for a deleted account: everything is in the Trash). */
  bytes_files: number
  bytes_trash: number
  file_count: number
  /** Files in the Trash (what erasing it removes for good). */
  trash_file_count: number
  /** A deleted account whose Trash still holds files: when they are removed for good. */
  trash_expires_at: string | null
  identities: AdminIdentity[]
}

export interface AdminOverview {
  items: AdminAccount[]
  drive_total_bytes: number
  drive_free_bytes: number
}

export interface ResetLink {
  url: string
  expires_at: string
  /** The person has a connected chat and was told a link was created (the link itself is never sent). */
  chat_notified: boolean
}

/** Why the box refuses the administration endpoints to this caller, before any password is looked at. */
export type AdminRefusal = { kind: 'disabled' } | { kind: 'remote'; clientIp: string | null }

/** The refusal an error carries (`ADMIN_DISABLED`, `ADMIN_NOT_LOCAL`), or null for any other error. */
export function adminRefusal(error: unknown): AdminRefusal | null {
  if (!(error instanceof ApiError)) return null
  if (error.code === 'ADMIN_DISABLED') return { kind: 'disabled' }
  if (error.code !== 'ADMIN_NOT_LOCAL') return null
  const details = error.extra.details
  const ip = typeof details === 'object' && details !== null && 'client_ip' in details ? (details as { client_ip: unknown }).client_ip : null
  return { kind: 'remote', clientIp: typeof ip === 'string' ? ip : null }
}

export const isPasswordError = (error: unknown): boolean => error instanceof ApiError && (error.code === 'ADMIN_PASSWORD_INVALID' || error.code === 'ADMIN_PASSWORD_REQUIRED')

/** The people this box has, with their storage, and the drive's own figures. */
export const fetchOverview = (password: string, signal?: AbortSignal) => api<AdminOverview>('/admin/users', { adminPassword: password, signal })

/**
 * Asks the box about the administration endpoints with `password` (a cheap, empty query). Resolves when
 * they are open to this caller with it; rejects with the refusal or the wrong-password error otherwise.
 */
export const verifyAdmin = (password: string, signal?: AbortSignal) =>
  api<unknown>('/admin/users?status=pending', { adminPassword: password, signal }).then(() => undefined)

/** The account as the person-selecting field of the admin endpoints wants it (one of its identities). */
const target = (account: AdminAccount) => {
  const identity = account.identities[0]
  return identity ? { identifier: identity.identifier, provider: identity.provider } : { identifier: account.username }
}

const act = <T>(path: string, password: string, account: AdminAccount) => api<T>(path, { method: 'POST', adminPassword: password, body: target(account) })

export const approveAccount = (password: string, account: AdminAccount) => act<unknown>('/admin/users/approve', password, account)
export const rejectAccount = (password: string, account: AdminAccount) => act<unknown>('/admin/users/reject', password, account)
export const deleteAccount = (password: string, account: AdminAccount) => act<unknown>('/admin/users/delete', password, account)
export const restoreAccount = (password: string, account: AdminAccount) => act<unknown>('/admin/users/restore', password, account)
export const purgeTrash = (password: string, account: AdminAccount) => act<{ deleted_count: number; freed_bytes: number }>('/admin/trash/purge', password, account)

export const createResetLink = (password: string, id: string) =>
  api<ResetLink>(`/admin/users/${encodeURIComponent(id)}/reset-link`, { method: 'POST', adminPassword: password })

/** Removes the member's link in one chat app (the others stay; their *Approve New Devices* turns off only with the last link); works even when none is linked. */
export const removeChatLink = (password: string, id: string, app: ChatApp) =>
  api<{ user_id: string; app: ChatApp; was_linked: boolean }>(`/admin/users/${encodeURIComponent(id)}/chat/${app}`, { method: 'DELETE', adminPassword: password })

/** Who may create an account: anyone at once, anyone after approval, or no one. */
export type RegistrationMode = 'open' | 'approval' | 'closed'

export const fetchRegistration = (password: string, signal?: AbortSignal) =>
  api<{ mode: RegistrationMode }>('/admin/registration', { adminPassword: password, signal }).then((data) => data.mode)

export const setRegistration = (password: string, mode: RegistrationMode) =>
  api<{ mode: RegistrationMode }>('/admin/registration', { method: 'PUT', adminPassword: password, body: { mode } }).then((data) => data.mode)

export interface AdminChatPaired {
  id: string
  label: string
  /** The name with only its first character kept (`M***`). */
  masked_name: string
  paired_at: string
  /** The box cannot message this admin until they message it in the chat again. */
  unreachable: boolean
}

/** The monthly LINE allowance (LINE only). `unlimited`: no cap, only `used` is known; `unavailable`: the box could not read it, no numbers. */
export interface ChatQuota {
  state: 'known' | 'unavailable' | 'unlimited'
  limit: number | null
  used: number | null
  remaining: number | null
  /** Every member linked on LINE gets one message when `used` reaches this. */
  warn_at: number | null
  /** Messages kept for approvals and reset links: min(max(2 x members on LINE, 5), 10% of the limit); null unless `known`. */
  reserve: number | null
  /** `limit - reserve`: reminders and new-sign-in alerts pause when `used` reaches this; approvals and reset links go on. */
  reserve_at: number | null
  /** The day the count starts again (`YYYY-MM-DD`). */
  resets_at: string
  updated_at: string | null
}

/** One chat app on the Administration page. `enabled: false`: no keys are set, and `members_connected` / `admins` count what is kept. */
export interface AdminChatApp {
  app: ChatApp
  enabled: boolean
  /** The bot or Official Account id without `@`; null until the box has looked it up. */
  bot_username: string | null
  last_checked_at: string | null
  members_connected: number
  /** Display names of members this app cannot reach. */
  unreachable_members: string[]
  /** Null for every app but LINE. */
  quota: ChatQuota | null
  /** `credentials_rejected`: the app refused its keys and is paused; `temporary_failure`: the app is unreachable for now. */
  state: ChatAppState
  /** Since when the state holds (RFC3339), null while `ok` or `off`. */
  state_since: string | null
  admins: AdminChatPaired[]
}

/** Every app in a fixed order (Telegram, LINE), and how many accounts could connect. */
export interface AdminChat {
  members_total: number
  apps: AdminChatApp[]
}

export const fetchAdminChat = (password: string, signal?: AbortSignal) => api<AdminChat>('/admin/chat', { adminPassword: password, signal })

/** Checks the keys and re-reads the LINE usage now, for one app or (without `app`) every app that is on; returns the fresh status. */
export const checkAdminChat = (password: string, app?: ChatApp) => api<AdminChat>(`/admin/chat/check${app ? `?app=${app}` : ''}`, { method: 'POST', adminPassword: password })

export interface AdminPairing {
  /** Eight characters; the administrator sends `/pair CODE` in the chat. */
  code: string
  expires_at: string
  bot_username: string | null
  /** LINE only: the add-as-friend link (the QR). */
  friend_link: string | null
  /** LINE only: opens the chat with `/pair CODE` filled in. */
  link: string | null
}

export const createAdminPairing = (password: string, app: ChatApp) => api<AdminPairing>('/admin/chat/pairing', { method: 'POST', adminPassword: password, body: { app } })

export const unpairAdmin = (password: string, id: string) =>
  api<{ id: string; app: ChatApp; label: string }>(`/admin/chat/admins/${encodeURIComponent(id)}`, { method: 'DELETE', adminPassword: password })
