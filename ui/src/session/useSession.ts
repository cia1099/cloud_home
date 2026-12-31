import { createContext, useContext } from 'react'
import type { ApprovalRequest, Credentials, Registration, User } from '../api/auth'
import { ApiError } from '../api/client'

export type Session =
  | { phase: 'loading' }
  | { phase: 'error'; error: unknown }
  /**
   * `ended`: why a session that was there is gone (`account`: another account signed in to this browser;
   * `signed_out`: Sign Out was pressed). Null: there was none when the app opened.
   * `firstAccount`: the box has no account yet, so the visitor is asked to create the first one.
   */
  | { phase: 'anon'; ended: 'expired' | 'account' | 'signed_out' | null; firstAccount: boolean }
  | { phase: 'authed'; user: User }

/** The box answers but has no drive (it may have started without it); the session is asked for again until it has one. */
export const isDriveMissing = (session: Session) => session.phase === 'error' && session.error instanceof ApiError && session.error.code === 'DRIVE_UNAVAILABLE'

/** `approval_needed`: this device must be approved in the account's chat first; no session exists yet. */
export type SignInOutcome = { status: 'signed_in' | 'pending_approval' } | { status: 'approval_needed'; request: ApprovalRequest }

export interface SessionApi {
  session: Session
  signIn: (credentials: Credentials) => Promise<SignInOutcome>
  /** Resolves to `pending_approval` when the account waits for the administrator (no session is created). */
  signUp: (registration: Registration) => Promise<'signed_in' | 'pending_approval'>
  /** Finishes a third-party sign-in; `pending_approval` (administrator) creates no session. */
  signInWithGoogle: (idToken: string) => Promise<SignInOutcome>
  confirmGoogleLink: (token: string, password: string) => Promise<SignInOutcome>
  signOut: () => Promise<void>
  /** Replaces the signed-in user after a profile change (the API returns the updated user). */
  setUser: (user: User) => void
  /** Re-runs `GET /auth/me` after a failed start (for example while offline). */
  retry: () => void
}

export const SessionContext = createContext<SessionApi | null>(null)

export function useSession(): SessionApi {
  const value = useContext(SessionContext)
  if (!value) throw new Error('useSession outside SessionProvider')
  return value
}
