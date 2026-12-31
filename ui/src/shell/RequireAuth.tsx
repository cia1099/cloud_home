import { useState } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { errorKey } from '../api/errors'
import type { AskedFor } from '../auth/redirect'
import { Icon } from '../components/Icon'
import { Loading } from '../components/Loading'
import { useI18n } from '../i18n/useI18n'
import { useSession } from '../session/useSession'
import { EventStreamProvider } from '../sse/EventStreamProvider'
import { deviceAccount } from './mode'

/** Guards the signed-in app: loading, failed start, redirect to sign-in (remembering the route), or the app. */
export function RequireAuth() {
  const { t } = useI18n()
  const { session, retry } = useSession()
  const location = useLocation()
  // The account this tab showed: a session that ends here leaves its page to that account only.
  const [shown, setShown] = useState<string | null>(null)
  if (session.phase === 'authed' && shown !== session.user.id) setShown(session.user.id)

  if (session.phase === 'loading') {
    return <Loading />
  }
  if (session.phase === 'error') {
    return (
      <div className="centered">
        <div className="state" role="alert">
          <span className="big">
            <Icon name="wifioff" size={44} />
          </span>
          <p>{t(errorKey(session.error))}</p>
          <button type="button" className="btn primary" onClick={retry}>
            {t('retry')}
          </button>
        </div>
      </div>
    )
  }
  if (session.phase === 'anon') {
    // The page on screen is not carried over after Sign Out, nor after another account signed in to the browser.
    const left = session.ended === 'signed_out' || session.ended === 'account'
    const asked: AskedFor | null = left ? null : { from: location.pathname + location.search, account: shown ?? deviceAccount() }
    return <Navigate to={session.firstAccount ? '/register' : '/signin'} replace state={asked} />
  }
  return (
    <EventStreamProvider>
      <Outlet />
    </EventStreamProvider>
  )
}
