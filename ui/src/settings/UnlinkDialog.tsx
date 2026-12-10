import { useEffect, useRef, useState, type FormEvent } from 'react'
import { fetchMe, type User } from '../api/auth'
import { ApiError } from '../api/client'
import { errorKey } from '../api/errors'
import { fetchFirebaseConfig } from '../api/firebase'
import { fetchUnlinkStatus, reauth, unlinkIdentity, type UnlinkRequest, type UnlinkStatus } from '../api/methods'
import { POLL_MS } from '../auth/approval'
import { firebaseFailure, googleIdToken, PopupClosed } from '../auth/googleSignIn'
import { PasswordField } from '../auth/PasswordField'
import { formatRemaining } from '../chat/model'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icon'
import type { MessageKey } from '../i18n/messages/en'
import { useI18n } from '../i18n/useI18n'

type Ended = Exclude<UnlinkStatus, 'pending' | 'done'>

type Step = { kind: 'confirm' } | { kind: 'reauth' } | { kind: 'wait'; request: UnlinkRequest } | { kind: 'ended'; status: Ended }

const ENDED: Record<Ended, MessageKey> = {
  declined: 'methods.unlink.declined',
  expired: 'methods.unlink.expired',
  failed: 'methods.unlink.failed',
}

const providerName = (provider: string) => provider.charAt(0).toUpperCase() + provider.slice(1)

/**
 * Unlinks a third-party sign-in method (R-103). With a linked chat the removal is approved there;
 * without one the session must have signed in lately, otherwise the person re-enters the password
 * (or signs in with Google once more) and the unlink is sent again.
 */
export function UnlinkDialog({ user, provider, onDone, onClose }: { user: User; provider: string; onDone: (user: User) => void; onClose: () => void }) {
  const { t } = useI18n()
  const [step, setStep] = useState<Step>({ kind: 'confirm' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const name = providerName(provider)

  const run = () => {
    setBusy(true)
    setError(null)
    unlinkIdentity(provider)
      .then(
        (result) => {
          if (result.status === 'done') onDone(result.user)
          else setStep({ kind: 'wait', request: result.request })
        },
        (cause: unknown) => {
          if (cause instanceof ApiError && cause.code === 'REAUTH_REQUIRED') setStep({ kind: 'reauth' })
          else setError(t(errorKey(cause)))
        },
      )
      .finally(() => setBusy(false))
  }

  if (step.kind === 'wait') return <WaitStep request={step.request} onDone={onDone} onEnded={(status) => setStep({ kind: 'ended', status })} onClose={onClose} />

  if (step.kind === 'ended') {
    return (
      <Dialog title={t('methods.unlink.ended_t')} onClose={onClose}>
        <p className="hint">{t(ENDED[step.status])}</p>
        <div className="row-end">
          <button type="button" className="btn primary" onClick={onClose}>
            {t('share.done')}
          </button>
        </div>
      </Dialog>
    )
  }

  if (step.kind === 'reauth') return <ReauthStep user={user} onProven={run} onClose={onClose} />

  return (
    <Dialog title={t('methods.unlink.title', { provider: name })} alert onClose={onClose}>
      <p className="hint">{t('methods.unlink.text', { provider: name })}</p>
      <div role="alert">
        {error && (
          <p className="hint err">
            <Icon name="alert" size={14} />
            {error}
          </p>
        )}
      </div>
      <div className="row-end">
        <button type="button" className="btn plain" onClick={onClose}>
          {t('files.cancel')}
        </button>
        <button type="button" className="btn danger" disabled={busy} onClick={run}>
          {t('methods.unlink.confirm')}
        </button>
      </div>
    </Dialog>
  )
}

/** The unlink waits for Approve in the chat; polls until it is answered, then reloads the account. */
function WaitStep({ request, onDone, onEnded, onClose }: { request: UnlinkRequest; onDone: (user: User) => void; onEnded: (status: Ended) => void; onClose: () => void }) {
  const { t } = useI18n()
  const [now, setNow] = useState(() => Date.now())
  const expiresAt = Date.parse(request.expires_at)
  // The callbacks change on every render of the parent; the polling must not restart with them.
  const callbacks = useRef({ onDone, onEnded })
  useEffect(() => {
    callbacks.current = { onDone, onEnded }
  })

  useEffect(() => {
    const controller = new AbortController()
    let timer: number | undefined
    const poll = async () => {
      try {
        const status = await fetchUnlinkStatus(request.request_id, controller.signal)
        if (status === 'done') {
          callbacks.current.onDone(await fetchMe(controller.signal))
          return
        }
        if (status !== 'pending') {
          callbacks.current.onEnded(status)
          return
        }
      } catch {
        if (controller.signal.aborted) return
      }
      timer = window.setTimeout(() => void poll(), POLL_MS)
    }
    void poll()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [request.request_id])

  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(tick)
  }, [])

  return (
    <Dialog title={t('methods.unlink.wait_t')} onClose={onClose}>
      <p className="hint">{t(request.chat_name ? 'methods.unlink.wait_x' : 'methods.unlink.wait_x_unnamed', { name: request.chat_name ?? '' })}</p>
      <p className="hint num" role="timer" aria-live="off">
        {t('approval_wait.remaining', { time: formatRemaining(expiresAt - now) })}
      </p>
      <div className="row-end">
        <button type="button" className="btn plain" onClick={onClose}>
          {t('methods.unlink.stop_waiting')}
        </button>
      </div>
    </Dialog>
  )
}

/** Proves it is still the owner: the password, or Google when it is linked. */
function ReauthStep({ user, onProven, onClose }: { user: User; onProven: () => void; onClose: () => void }) {
  const { t } = useI18n()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const hasGoogle = user.identities.some((i) => i.provider === 'google')

  const prove = async (proof: () => Promise<{ password: string } | { id_token: string }>) => {
    setBusy(true)
    setError(null)
    try {
      await reauth(await proof())
      onProven()
    } catch (cause) {
      setBusy(false)
      if (cause instanceof PopupClosed) return
      const firebase = firebaseFailure(cause, window.location.hostname)
      setError(cause instanceof ApiError && cause.status === 401 ? t('account.password.wrong') : firebase ? t(firebase.key, firebase.params) : t(errorKey(cause)))
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void prove(() => Promise.resolve({ password }))
  }

  return (
    <Dialog title={t('methods.reauth.title')} onClose={onClose}>
      <p className="hint">{t('methods.reauth.text')}</p>
      <form className="dialog-form" onSubmit={submit}>
        {user.has_password && <PasswordField autoComplete="current-password" value={password} onChange={setPassword} invalid={error !== null} />}
        <div role="alert">
          {error && (
            <p className="hint err">
              <Icon name="alert" size={14} />
              {error}
            </p>
          )}
        </div>
        <div className="row-end">
          <button type="button" className="btn plain" onClick={onClose}>
            {t('files.cancel')}
          </button>
          {hasGoogle && (
            <button type="button" className="btn plain" disabled={busy} onClick={() => void prove(async () => ({ id_token: await googleIdToken(await fetchFirebaseConfig()) }))}>
              {t('oauth.continue_google')}
            </button>
          )}
          {user.has_password && (
            <button type="submit" className="btn primary" disabled={busy || password === ''}>
              {t('methods.reauth.confirm')}
            </button>
          )}
        </div>
      </form>
    </Dialog>
  )
}
