import type { AdminAccount } from '../api/admin'
import type { MessageKey } from '../i18n/messages/en'

/** Why an account cannot get a reset link (the message under the button), or `null` when it can. */
export function resetBlockedReason(account: AdminAccount): MessageKey | null {
  if (account.approval_status === 'pending') return 'admin.acct.no_pending'
  if (account.approval_status === 'rejected') return 'admin.acct.no_rejected'
  return null
}

/** Whole minutes, or whole hours when they divide evenly, until `expiresAt` (never below one minute). */
export function lifetime(expiresAt: string, now: number): { value: number; unit: 'minute' | 'hour' } {
  const minutes = Math.max(1, Math.round((Date.parse(expiresAt) - now) / 60_000))
  return minutes >= 60 && minutes % 60 === 0 ? { value: minutes / 60, unit: 'hour' } : { value: minutes, unit: 'minute' }
}
