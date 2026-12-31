import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  fetchMe,
  fetchNeedsFirstAccount,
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
import { isDriveMissing, SessionContext, type Session, type SignInOutcome } from './useSession'

const DRIVE_RETRY_MS = 5000

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ phase: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const authed = useRef(false)

  useEffect(() => {
    authed.current = session.phase === 'authed'
  }, [session.phase])

  // `GET /auth/me` on load (app-spec section 8). 401 simply means "not signed in"; only then is the box asked whether it
  // has an account at all, and the page stays loading until both answers are there.
  useEffect(() => {
    const controller = new AbortController()
    fetchMe(controller.signal).then(
      (user) => setSession({ phase: 'authed', user }),
      async (error: unknown) => {
        if (controller.signal.aborted) return
        if (error instanceof ApiError && error.status === 401) {
          const firstAccount = await fetchNeedsFirstAccount(controller.signal)
          if (!controller.signal.aborted) setSession({ phase: 'anon', expired: false, firstAccount })
          return
        }
        setSession((was) => {
          // The box restarts its listener when the drive appears: a request that falls into that gap keeps the waiting state.
          if (isDriveMissing(was) && error instanceof ApiError && error.code === 'NETWORK') return { ...was }
          return { phase: 'error', error }
        })
      },
    )
    return () => controller.abort()
  }, [attempt])

  // Without the drive, ask again every 5 s, so that the page continues by itself.
  useEffect(() => {
    if (!isDriveMissing(session)) return
    const timer = window.setTimeout(() => setAttempt((n) => n + 1), DRIVE_RETRY_MS)
    return () => window.clearTimeout(timer)
  }, [session])

  // A 401 while signed in means the session ended: back to sign-in, keeping the route (see RequireAuth).
  useEffect(() => {
    setUnauthorizedHandler(() => {
      if (authed.current) setSession({ phase: 'anon', expired: true, firstAccount: false })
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
    // Waiting for approval: somebody else was first, so the welcome is over.
    else setSession((was) => (was.phase === 'anon' ? { ...was, firstAccount: false } : was))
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
    setSession({ phase: 'anon', expired: false, firstAccount: false })
  }, [session])

  const setUser = useCallback((user: User) => setSession({ phase: 'authed', user }), [])

  const retry = useCallback(() => {
    // The waiting page stays while it asks: no spinner in between.
    setSession((was) => (isDriveMissing(was) ? was : { phase: 'loading' }))
    setAttempt((n) => n + 1)
  }, [])

  const value = useMemo(() => ({ session, signIn, signUp, signInWithGoogle, confirmGoogleLink, signOut, setUser, retry }), [session, signIn, signUp, signInWithGoogle, confirmGoogleLink, signOut, setUser, retry])
  return <SessionContext value={value}>{children}</SessionContext>
}
