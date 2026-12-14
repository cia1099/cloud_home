import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  fetchMe,
  login as apiLogin,
  logout as apiLogout,
  register as apiRegister,
  type Credentials,
  type Registration,
  type User,
} from '../api/auth'
import { firebaseLinkConfirm, firebaseLogin } from '../api/firebase'
import { ApiError, setUnauthorizedHandler } from '../api/client'
import { forgetPositions } from '../player/storage'
import { SessionContext, type Session, type SignInOutcome } from './useSession'

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ phase: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const authed = useRef(false)

  useEffect(() => {
    authed.current = session.phase === 'authed'
  }, [session.phase])

  // `GET /auth/me` on load (app-spec section 8). 401 simply means "not signed in".
  useEffect(() => {
    const controller = new AbortController()
    fetchMe(controller.signal).then(
      (user) => setSession({ phase: 'authed', user }),
      (error: unknown) => {
        if (controller.signal.aborted) return
        setSession(error instanceof ApiError && error.status === 401 ? { phase: 'anon', expired: false } : { phase: 'error', error })
      },
    )
    return () => controller.abort()
  }, [attempt])

  // A 401 while signed in means the session ended: back to sign-in, keeping the route (see RequireAuth).
  useEffect(() => {
    setUnauthorizedHandler(() => {
      if (authed.current) setSession({ phase: 'anon', expired: true })
    })
    return () => setUnauthorizedHandler(undefined)
  }, [])

  const signIn = useCallback(async (credentials: Credentials): Promise<SignInOutcome> => {
    const result = await apiLogin(credentials)
    if (result.status === 'signed_in') setSession({ phase: 'authed', user: result.user })
    return result.status === 'signed_in' ? ({ status: 'signed_in' } as const) : result
  }, [])

  const signUp = useCallback(async (registration: Registration) => {
    const result = await apiRegister(registration)
    if (result.status === 'signed_in') setSession({ phase: 'authed', user: result.user })
    return result.status
  }, [])

  const signInWithGoogle = useCallback(async (idToken: string): Promise<SignInOutcome> => {
    const result = await firebaseLogin(idToken)
    if (result.status === 'signed_in') setSession({ phase: 'authed', user: result.user })
    return result.status === 'signed_in' ? ({ status: 'signed_in' } as const) : result
  }, [])

  const confirmGoogleLink = useCallback(async (token: string, password: string): Promise<SignInOutcome> => {
    const result = await firebaseLinkConfirm(token, password)
    if (result.status === 'signed_in') setSession({ phase: 'authed', user: result.user })
    return result.status === 'signed_in' ? ({ status: 'signed_in' } as const) : result
  }, [])

  const signOut = useCallback(async () => {
    // The cookie is cleared by the server; even if the request fails the user wants out.
    await apiLogout().catch(() => undefined)
    if (session.phase === 'authed') forgetPositions(session.user.id)
    setSession({ phase: 'anon', expired: false })
  }, [session])

  const setUser = useCallback((user: User) => setSession({ phase: 'authed', user }), [])

  const retry = useCallback(() => {
    setSession({ phase: 'loading' })
    setAttempt((n) => n + 1)
  }, [])

  const value = useMemo(() => ({ session, signIn, signUp, signInWithGoogle, confirmGoogleLink, signOut, setUser, retry }), [session, signIn, signUp, signInWithGoogle, confirmGoogleLink, signOut, setUser, retry])
  return <SessionContext value={value}>{children}</SessionContext>
}
