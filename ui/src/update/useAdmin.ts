import { createContext, useContext } from 'react'
import type { AdminRefusal } from '../api/admin'

/**
 * checking: probing. disabled / remote: the box refuses this caller before any password (no administrator
 * password set, or the caller is not on the home network). locked: the password is needed. unlocked: it was accepted.
 */
export type AdminAccess = { state: 'checking' } | { state: 'locked' } | { state: 'disabled' } | { state: 'remote'; clientIp: string | null } | { state: 'unlocked'; password: string }

/** What the password sheet explains it is for. */
export type UnlockReason = 'settings' | 'force'

export interface AdminApi {
  access: AdminAccess
  /** Verifies the password with the box; rejects with the `ApiError` when it is wrong or the box refuses. */
  unlock: (password: string) => Promise<void>
  /** Forgets the password of this tab. */
  lock: () => void
  /** Asks the box again whether it opens administration to this caller (after a refusal, or a changed password). */
  recheck: () => void
  /** Opens the password sheet; resolves true once this tab is unlocked, false when it was dismissed. */
  requestUnlock: (reason: UnlockReason) => Promise<boolean>
}

export const AdminContext = createContext<AdminApi | null>(null)

export function useAdmin(): AdminApi {
  const value = useContext(AdminContext)
  if (!value) throw new Error('useAdmin outside AdminProvider')
  return value
}

export const accessFromRefusal = (refusal: AdminRefusal): AdminAccess => (refusal.kind === 'disabled' ? { state: 'disabled' } : { state: 'remote', clientIp: refusal.clientIp })
