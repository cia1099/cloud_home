import { useCallback, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation } from 'react-router'
import type { ApprovalRequest } from '../api/auth'
import { ApiError } from '../api/client'
import { errorKey } from '../api/errors'
import { Icon } from '../components/Icon'
import { useCoarse } from '../files/useCoarse'
import { useI18n } from '../i18n/useI18n'
import type { MessageKey } from '../i18n/messages/en'
import { useSession } from '../session/useSession'
import { usePageTitle } from '../shell/usePageTitle'
import { ApprovalWait } from './ApprovalWait'
import { AuthLayout } from './AuthLayout'
import { GoogleButton } from './GoogleButton'
import { PasswordField } from './PasswordField'
import { redirectTarget } from './redirect'
import { StatusScreen, type StatusKind } from './StatusScreen'

export function SignInPage() {
  const { t } = useI18n()
  const coarse = useCoarse()
  const { session, signIn, setUser } = useSession()
  const location = useLocation()
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<'credentials' | MessageKey | null>(null)
  const [status, setStatus] = useState<StatusKind | null>(null)
  const [approval, setApproval] = useState<ApprovalRequest | null>(null)
  const identifierRef = useRef<HTMLInputElement>(null)
  const leaveApproval = useCallback(() => setApproval(null), [])
  // The waiting and status screens name the window themselves.
  usePageTitle(approval || status ? null : t('auth.sign_in.title'))

  if (session.phase === 'authed') return <Navigate to={redirectTarget(location.state, session.user.id)} replace />

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setFailure(null)
    try {
      const outcome = await signIn({ identifier: identifier.trim(), password })
      if (outcome.status === 'approval_needed') setApproval(outcome.request)
    } catch (cause) {
      // The same message on both fields for 401: never hint which one was wrong.
      if (cause instanceof ApiError && cause.code === 'ACCOUNT_PENDING') setStatus('account-pending')
      else if (cause instanceof ApiError && cause.code === 'ACCOUNT_REJECTED') setStatus('rejected')
      else if (cause instanceof ApiError && cause.status === 401) {
        setFailure('credentials')
        identifierRef.current?.focus()
      } else {
        setFailure(errorKey(cause))
      }
    } finally {
      setBusy(false)
    }
  }

  if (approval) {
    return (
      <AuthLayout>
        <ApprovalWait request={approval} onApproved={setUser} onBack={leaveApproval} />
      </AuthLayout>
    )
  }

  if (status) {
    return (
      <AuthLayout>
        <StatusScreen kind={status} onBack={() => setStatus(null)} />
      </AuthLayout>
    )
  }

  // On a box without any account every password is refused: say that, and mark no field.
  const empty = session.phase === 'anon' && session.firstAccount
  const invalid = failure === 'credentials' && !empty
  // A session that was taken away says why; after Sign Out there is nothing to explain.
  const ended = session.phase === 'anon' && session.ended !== 'signed_out' ? session.ended : null
  return (
    <AuthLayout>
      <h1>{t('auth.sign_in.title')}</h1>
      <p className="sub">{t('auth.sign_in.sub')}</p>
      {ended && (
        <p id="signin-notice" className="notice" role="status">
          <Icon name="alert" size={18} />
          {t(ended === 'account' ? 'error.ACCOUNT_CHANGED' : 'session.expired')}
        </p>
      )}
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="identifier">{t('auth.identifier')}</label>
          <input
            id="identifier"
            ref={identifierRef}
            className="input"
            type="text"
            inputMode="email"
            autoComplete="username"
            // With a keyboard the cursor starts here; on a phone the keyboard would cover the page.
            autoFocus={!coarse}
            autoCapitalize="none"
            spellCheck={false}
            placeholder={t('auth.identifier.placeholder')}
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            aria-invalid={invalid || undefined}
            // The cursor starts here, past the notice: a screen reader hears it with the field.
            aria-describedby={ended ? 'signin-notice' : undefined}
            required
          />
        </div>
        <PasswordField value={password} onChange={setPassword} invalid={invalid} autoComplete="current-password" />
        <p className="forgot-link">
          <Link to="/forgot" state={{ identifier: identifier.trim() }}>
            {t('forgot.title')}
          </Link>
        </p>
        <div role="alert">
          {failure && (
            <p className="hint err">
              <Icon name="alert" size={16} />
              {t(failure !== 'credentials' ? failure : empty ? 'auth.first.none' : 'auth.wrong_credentials')}
            </p>
          )}
        </div>
        <button type="submit" className="btn primary lg block" disabled={busy}>
          {t('auth.sign_in')}
        </button>
      </form>
      <GoogleButton onApproval={setApproval} />
      <p className="auth-foot">
        {t('auth.no_account')} <Link to="/register">{t('auth.register')}</Link>
      </p>
    </AuthLayout>
  )
}
