import type { ApprovalStatus } from '../api/auth'

/** How often the waiting screen asks the server whether the chat answered. */
export const POLL_MS = 2500

/** "Send Again" becomes available this long after the request was sent (the server rate-limits it too). */
export const RESEND_AFTER_MS = 30_000

/** `cancelled` comes from a cancel made elsewhere; the screen simply returns to sign-in. */
export const outcomeOf = (status: ApprovalStatus): 'wait' | 'code' | 'declined' | 'expired' | 'cancelled' => (status === 'pending' ? 'wait' : status === 'code_required' ? 'code' : status)

export const APPROVAL_CODE_LENGTH = 4

/** Keeps digits only (so a pasted " 4 8 2 1" works), at most the code length. */
export const cleanApprovalCode = (raw: string): string => raw.replace(/\D/g, '').slice(0, APPROVAL_CODE_LENGTH)

/** Share of the wait that is left, 0 to 1, for the progress ring. */
export function remainingShare(now: number, startedAt: number, expiresAt: number): number {
  const total = expiresAt - startedAt
  if (total <= 0) return 0
  return Math.min(1, Math.max(0, (expiresAt - now) / total))
}
