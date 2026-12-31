import { useCallback, useId, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'
import type { ApprovalRequest } from '../api/auth'
import { ApiError } from '../api/client'
import { errorKey } from '../api/errors'
import { Icon } from '../components/Icon'
import { Loading } from '../components/Loading'
import { useCoarse } from '../files/useCoarse'
import { useI18n } from '../i18n/useI18n'
import type { MessageKey } from '../i18n/messages/en'
import { usePageTitle } from '../shell/usePageTitle'
import { useSession } from '../session/useSession'
import { byRegion, checkPhone, regionName, SUGGESTED, type Country } from '../settings/countries'
import { ErrorLine } from '../settings/Parts'
import { PhoneField } from '../settings/PhoneField'
import { ApprovalWait } from './ApprovalWait'
import { AuthLayout } from './AuthLayout'
import { GoogleButton } from './GoogleButton'
import { PasswordField } from './PasswordField'
import { redirectTarget } from './redirect'
import { StatusScreen, type StatusKind } from './StatusScreen'

type Method = 'email' | 'phone'

export function RegisterPage() {
  const { t, locale } = useI18n()
  const coarse = useCoarse()
  const { session, signUp, setUser } = useSession()
  const navigate = useNavigate()
  const location = useLocation()
  const id = useId()
  const [username, setUsername] = useState('')
  const [method, setMethod] = useState<Method>('email')
  const [email, setEmail] = useState('')
  const [country, setCountry] = useState<Country>(() => byRegion(SUGGESTED[locale][0]))
  const [national, setNational] = useState('')
  /** The number was refused by the check below, on leaving the field or on Create Account. */
  const [badPhone, setBadPhone] = useState(false)
  const phoneInput = useRef<HTMLInputElement>(null)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<MessageKey | null>(null)
  const [status, setStatus] = useState<StatusKind | null>(null)
  const [approval, setApproval] = useState<ApprovalRequest | null>(null)
  const leaveApproval = useCallback(() => setApproval(null), [])

  // Whether this is the first account decides the words: nothing is named or shown before that is known.
  const first = session.phase === 'anon' && session.firstAccount
  // The waiting and status screens name the window themselves.
  usePageTitle(session.phase === 'loading' || approval || status ? null : t(first ? 'auth.first.title' : 'auth.register.title'))

  if (session.phase === 'authed') return <Navigate to={redirectTarget(location.state, session.user.id)} replace />

  async function submit(event: FormEvent) {
    event.preventDefault()
    const phone = method === 'phone' ? checkPhone(country, national) : null
    if (phone && !phone.ok) {
      setBadPhone(true)
      phoneInput.current?.focus()
      return
    }
    setBusy(true)
    setFailure(null)
    try {
      const outcome = await signUp({
        username: username.trim(),
        password,
        ...(phone ? { phone: phone.e164 } : { email: email.trim() }),
      })
      // 201: the session is already set and the route guard moves on. 202: wait for the administrator.
      if (outcome === 'pending_approval') navigate('/pending', { replace: true })
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === 'REGISTRATION_CLOSED') setStatus('closed')
      else if (cause instanceof ApiError && cause.code === 'REGISTRATION_BUSY') setStatus('busy')
      else setFailure(errorKey(cause))
    } finally {
      setBusy(false)
    }
  }

  if (session.phase === 'loading') return <Loading />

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
        <StatusScreen kind={status} onBack={() => navigate('/signin')} />
      </AuthLayout>
    )
  }

  return (
    <AuthLayout>
      <h1>{t(first ? 'auth.first.title' : 'auth.register.title')}</h1>
      <p className="sub">{t(first ? 'auth.first.sub' : 'auth.register.sub')}</p>
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor={`${id}-name`}>{t('auth.display_name')}</label>
          <input
            id={`${id}-name`}
            className="input"
            type="text"
            autoComplete="name"
            // With a keyboard the cursor starts here; on a phone the keyboard would cover the page.
            autoFocus={!coarse}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
          />
        </div>
        <div className="seg" role="group" aria-label={t('auth.method')}>
          {(['email', 'phone'] as const).map((m) => (
            <button key={m} type="button" aria-pressed={m === method} onClick={() => setMethod(m)}>
              {t(m === 'email' ? 'auth.email' : 'auth.phone')}
            </button>
          ))}
        </div>
        {method === 'email' ? (
          <div className="field">
            <label htmlFor={`${id}-id`}>{t('auth.email')}</label>
            <input
              id={`${id}-id`}
              className="input"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="name@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
        ) : (
          <div>
            <PhoneField
              inputRef={phoneInput}
              country={country}
              onCountry={(next) => {
                setCountry(next)
                setBadPhone(false)
              }}
              value={national}
              onChange={(value) => {
                setNational(value)
                setBadPhone(false)
              }}
              onBlur={() => {
                if (national.trim() !== '') setBadPhone(!checkPhone(country, national).ok)
              }}
              invalid={badPhone}
              describedBy={`${id}-phone-error`}
            />
            <ErrorLine id={`${id}-phone-error`} message={badPhone ? t('account.id.phone_bad', { country: regionName(locale, country.region) }) : null} />
          </div>
        )}
        <PasswordField value={password} onChange={setPassword} autoComplete="new-password" hint={t('auth.password.hint')} />
        <div role="alert">
          {failure && (
            <p className="hint err">
              <Icon name="alert" size={16} />
              {t(failure)}
            </p>
          )}
        </div>
        <button type="submit" className="btn primary lg block" disabled={busy}>
          {t('auth.register')}
        </button>
      </form>
      <GoogleButton onApproval={setApproval} />
      <p className="auth-foot">
        {t('auth.have_account')} <Link to="/signin">{t('auth.sign_in')}</Link>
      </p>
    </AuthLayout>
  )
}
