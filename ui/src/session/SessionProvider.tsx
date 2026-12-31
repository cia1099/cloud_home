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
import { accountLost, ApiError, onAccountChanged, setApiAccount, setUnauthorizedHandler } from '../api/client'
import { forgetMapsConfig } from '../maps/useMaps'
import { forgetPositions } from '../player/storage'
import { claimDevice, forgetLastScreen } from '../shell/mode'
import { isDriveMissing, SessionContext, type Session, type SignInOutcome } from './useSession'

const DRIVE_RETRY_MS = 5000
/** Carries "another account signed in" across the reload that clears the page. */
const ACCOUNT_CHANGED_KEY = 'session.account_changed'

/** The tab starts on the sign-in page when it reloaded for that reason: it does not take over the other account. */
function initialSession(): Session {
  try {
    if (sessionStorage.getItem(ACCOUNT_CHANGED_KEY) !== null) return { phase: 'anon', ended: 'account', firstAccount: false }
  } catch {
    // Storage blocked: the reload shows the account the browser has now.
  }
  return { phase: 'loading' }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>(initialSession)
  const [startsSignedOut] = useState(() => session.phase === 'anon')
  const [attempt, setAttempt] = useState(0)
  const authed = useRef(false)

  useEffect(() => {
    authed.current = session.phase === 'authed'
  }, [session.phase])

  /** The account is named to the box from here on, before the app's first request. */
  const enter = useCallback((user: User) => {
    setApiAccount(user.id)
    claimDevice(user.id)
    setSession({ phase: 'authed', user })
  }, [])

  // Forgotten only after the app and its queues are gone: what they still send carries the old account and is refused.
  useEffect(() => {
    if (session.phase !== 'anon') return
    setApiAccount(null)
    forgetMapsConfig()
  }, [session.phase])

  // A full reload is the one way to be sure that nothing of the old account stays on screen or goes on running.
  useEffect(() => {
    try {
      sessionStorage.removeItem(ACCOUNT_CHANGED_KEY)
    } catch {
      // Storage blocked.
    }
    return onAccountChanged(() => {
      try {
        sessionStorage.setItem(ACCOUNT_CHANGED_KEY, '1')
      } catch {
        // Storage blocked.
      }
      window.location.replace('/signin')
    })
  }, [])

  // `GET /auth/me` on load (app-spec section 8). 401 simply means "not signed in"; only then is the box asked whether it
  // has an account at all, and the page stays loading until both answers are there.
  useEffect(() => {
    if (startsSignedOut) return
    const controller = new AbortController()
    fetchMe(controller.signal).then(
      enter,
      async (error: unknown) => {
        if (controller.signal.aborted) return
        if (error instanceof ApiError && error.status === 401) {
          const firstAccount = await fetchNeedsFirstAccount(controller.signal)
          if (!controller.signal.aborted) setSession({ phase: 'anon', ended: null, firstAccount })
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
  }, [attempt, startsSignedOut, enter])

  // Without the drive, ask again every 5 s, so that the page continues by itself.
  useEffect(() => {
    if (!isDriveMissing(session)) return
    const timer = window.setTimeout(() => setAttempt((n) => n + 1), DRIVE_RETRY_MS)
    return () => window.clearTimeout(timer)
  }, [session])

  // A 401 while signed in means the session ended: back to sign-in, keeping the route (see RequireAuth).
  useEffect(() => {
    setUnauthorizedHandler(() => {
      if (authed.current) setSession({ phase: 'anon', ended: 'expired', firstAccount: false })
    })
    return () => setUnauthorizedHandler(undefined)
  }, [])

  const signIn = useCallback(async (credentials: Credentials): Promise<SignInOutcome> => {
    const result = await apiLogin(credentials)
    if (result.status === 'signed_in') enter(result.user)
    return result.status === 'signed_in' ? ({ status: 'signed_in' } as const) : result
  }, [enter])

  const signUp = useCallback(async (registration: Registration) => {
    const result = await apiRegister(registration)
    if (result.status === 'signed_in') enter(result.user)
    // Waiting for approval: somebody else was first, so the welcome is over.
    else setSession((was) => (was.phase === 'anon' ? { ...was, firstAccount: false } : was))
    return result.status
  }, [enter])

  const signInWithGoogle = useCallback(async (idToken: string): Promise<SignInOutcome> => {
    const result = await firebaseLogin(idToken)
    if (result.status === 'signed_in') enter(result.user)
    return result.status === 'signed_in' ? ({ status: 'signed_in' } as const) : result
  }, [enter])

  const confirmGoogleLink = useCallback(async (token: string, password: string): Promise<SignInOutcome> => {
    const result = await firebaseLinkConfirm(token, password)
    if (result.status === 'signed_in') enter(result.user)
    return result.status === 'signed_in' ? ({ status: 'signed_in' } as const) : result
  }, [enter])

  const signOut = useCallback(async () => {
    // From here on a refused request is the sign-out itself, not a session that expired and keeps its page.
    authed.current = false
    // The cookie is cleared by the server; even if the request fails the user wants out.
    await apiLogout().catch(() => undefined)
    // Another account's cookie: the box ended nobody's session, and the tab is already on its way to sign-in.
    if (accountLost()) return
    if (session.phase === 'authed') forgetPositions(session.user.id)
    forgetLastScreen()
    setSession({ phase: 'anon', ended: 'signed_out', firstAccount: false })
  }, [session])

  const retry = useCallback(() => {
    // The waiting page stays while it asks: no spinner in between.
    setSession((was) => (isDriveMissing(was) ? was : { phase: 'loading' }))
    setAttempt((n) => n + 1)
  }, [])

  const value = useMemo(() => ({ session, signIn, signUp, signInWithGoogle, confirmGoogleLink, signOut, setUser: enter, retry }), [session, signIn, signUp, signInWithGoogle, confirmGoogleLink, signOut, enter, retry])
  return <SessionContext value={value}>{children}</SessionContext>
}
