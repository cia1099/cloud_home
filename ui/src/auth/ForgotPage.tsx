import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation } from 'react-router'
import { ApiError } from '../api/client'
import { errorKey } from '../api/errors'
import { requestReset } from '../api/reset'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import { useSession } from '../session/useSession'
import { usePageTitle } from '../shell/usePageTitle'
import { AuthLayout } from './AuthLayout'
import { redirectTarget } from './redirect'

/** The same wait for everyone, so the page cannot tell accounts apart. */
const RESEND_SECONDS = 60

/** `/forgot`: one field, and one answer whatever the account is (only the visitor's own IP limit differs). */
export function ForgotPage() {
  const { t } = useI18n()
  const { session } = useSession()
  const location = useLocation()
  const carried = (location.state as { identifier?: string } | null)?.identifier
  const [identifier, setIdentifier] = useState(carried ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [wait, setWait] = useState(0)
  const [sent, setSent] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  usePageTitle(t(sent ? 'forgot.sent_t' : 'forgot.title'))

  useEffect(() => {
    if (wait <= 0) return
    const timer = window.setTimeout(() => setWait((s) => s - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [wait])

  if (session.phase === 'authed') return <Navigate to={redirectTarget(location.state, session.user.id)} replace />

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await requestReset(identifier.trim())
      setSent(true)
      setWait(RESEND_SECONDS)
    } catch (cause) {
      setSent(false)
      setError(t(cause instanceof ApiError && cause.code === 'RATE_LIMITED' ? 'error.RATE_LIMITED' : errorKey(cause)))
      input.current?.focus()
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout>
      {sent ? (
        <>
          <span className="statusmark acc" aria-hidden="true">
            <Icon name="mail" size={34} />
          </span>
          <h1>{t('forgot.sent_t')}</h1>
          <p className="sub" role="status">
            {t('forgot.sent_x')}
          </p>
          <p className="hint centered-text">{t('forgot.sent_alt')}</p>
          <form onSubmit={submit}>
            <button type="submit" className="btn primary lg block" disabled={busy || wait > 0}>
              {wait > 0 ? t('forgot.resend_in', { s: wait }) : t('forgot.send')}
            </button>
          </form>
        </>
      ) : (
        <>
          <h1>{t('forgot.title')}</h1>
          <p className="sub">{t('forgot.sub')}</p>
          <form onSubmit={submit}>
            <div className="field">
              <label htmlFor="identifier">{t('auth.identifier')}</label>
              <input
                id="identifier"
                ref={input}
                className="input"
                type="text"
                inputMode="email"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                placeholder={t('auth.identifier.placeholder')}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'forgot-err' : undefined}
                required
                autoFocus
              />
              <div role="alert">
                {error && (
                  <p id="forgot-err" className="hint err">
                    <Icon name="alert" size={16} />
                    {error}
                  </p>
                )}
              </div>
            </div>
            <button type="submit" className="btn primary lg block" disabled={busy}>
              {t('forgot.send')}
            </button>
          </form>
        </>
      )}
      <Link className="btn plain block lg" to="/signin">
        {t('approval.back_to_sign_in')}
      </Link>
    </AuthLayout>
  )
}
