import { useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { ApiError } from '../api/client'
import { errorKey } from '../api/errors'
import { checkResetLink, resetPassword } from '../api/reset'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import { usePageTitle } from '../shell/usePageTitle'
import { AuthLayout } from './AuthLayout'
import { InAppNote } from './InAppNote'
import { PasswordField } from './PasswordField'

const MIN_PASSWORD = 8

type Phase = 'checking' | 'form' | 'done' | 'bad' | 'error'

/** `/reset/:token`: checks the link without using it up, then sets the password. No automatic sign-in afterwards. */
export function ResetPage() {
  const { t } = useI18n()
  const { token = '' } = useParams()
  const [phase, setPhase] = useState<Phase>('checking')
  const [attempt, setAttempt] = useState(0)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [blurred, setBlurred] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  usePageTitle(t(phase === 'bad' ? 'reset.bad_t' : phase === 'done' ? 'reset.done_t' : 'reset.title'))

  // The link is a secret: it must not leak to other sites through the Referer header.
  useEffect(() => {
    const meta = document.createElement('meta')
    meta.name = 'referrer'
    meta.content = 'no-referrer'
    document.head.append(meta)
    return () => meta.remove()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    checkResetLink(token, controller.signal).then(
      () => setPhase('form'),
      (cause: unknown) => {
        if (controller.signal.aborted) return
        if (cause instanceof ApiError && cause.code === 'RESET_LINK_INVALID') setPhase('bad')
        else {
          setFailure(t(errorKey(cause)))
          setPhase('error')
        }
      },
    )
    return () => controller.abort()
  }, [token, attempt, t])

  const short = password !== '' && password.length < MIN_PASSWORD
  const mismatch = blurred && confirm !== '' && confirm !== password

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBlurred(true)
    if (password.length < MIN_PASSWORD || password !== confirm) return
    setBusy(true)
    setFailure(null)
    try {
      await resetPassword(token, password)
      setPhase('done')
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === 'RESET_LINK_INVALID') setPhase('bad')
      else setFailure(t(errorKey(cause)))
    } finally {
      setBusy(false)
    }
  }

  if (phase === 'checking') {
    return (
      <AuthLayout>
        <div className="centered" role="status" aria-label={t('loading')}>
          <Icon name="spinner" size={32} className="spin" />
        </div>
      </AuthLayout>
    )
  }
  if (phase === 'error') {
    return (
      <AuthLayout>
        <span className="statusmark warn" aria-hidden="true">
          <Icon name="alert" size={34} />
        </span>
        <p className="sub" role="alert">
          {failure}
        </p>
        <button
          type="button"
          className="btn primary block lg"
          onClick={() => {
            setPhase('checking')
            setAttempt((n) => n + 1)
          }}
        >
          {t('retry')}
        </button>
      </AuthLayout>
    )
  }
  if (phase === 'bad') {
    return (
      <AuthLayout>
        <span className="statusmark warn" aria-hidden="true">
          <Icon name="clock" size={34} />
        </span>
        <h1>{t('reset.bad_t')}</h1>
        <p className="sub">{t('reset.bad_x')}</p>
        <Link className="btn primary block lg" to="/forgot">
          {t('reset.request_new')}
        </Link>
        <Link className="btn plain block lg" to="/signin">
          {t('approval.back_to_sign_in')}
        </Link>
      </AuthLayout>
    )
  }
  if (phase === 'done') return <ResetDone />
  return (
    <AuthLayout>
      <h1>{t('reset.title')}</h1>
      <p className="sub">{t('reset.sub')}</p>
      <InAppNote url={window.location.href} />
      <form onSubmit={submit} noValidate>
        <PasswordField
          label="reset.new"
          value={password}
          onChange={setPassword}
          invalid={short}
          autoComplete="new-password"
          hint={short ? t('reset.short') : t('auth.password.hint')}
          problem={short}
        />
        <div onBlur={() => setBlurred(true)}>
          <PasswordField label="reset.confirm" value={confirm} onChange={setConfirm} invalid={mismatch} autoComplete="new-password" hint={mismatch ? t('reset.mismatch') : undefined} problem={mismatch} />
        </div>
        <div role="alert">
          {failure && (
            <p className="hint err">
              <Icon name="alert" size={16} />
              {failure}
            </p>
          )}
        </div>
        <button type="submit" className="btn primary lg block" disabled={busy}>
          {t('reset.save')}
        </button>
      </form>
    </AuthLayout>
  )
}

/** The done page: no automatic sign-in. The note points at the sign-in page, since the used-up reset link is of no further use. */
export function ResetDone() {
  const { t } = useI18n()
  return (
    <AuthLayout>
      <span className="statusmark ok" aria-hidden="true">
        <Icon name="check" size={34} />
      </span>
      <h1>{t('reset.done_t')}</h1>
      <p className="sub" role="status">
        {t('reset.done_x')}
      </p>
      <InAppNote url={`${window.location.origin}/signin`} />
      <Link className="btn primary block lg" to="/signin">
        {t('auth.sign_in')}
      </Link>
    </AuthLayout>
  )
}
