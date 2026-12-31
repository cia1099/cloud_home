import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { cancelApproval, fetchApproval, resendApproval, submitApprovalCode, type ApprovalRequest, type User } from '../api/auth'
import { API_BASE, ApiError } from '../api/client'
import { errorKey } from '../api/errors'
import { Icon } from '../components/Icon'
import { formatRemaining } from '../chat/model'
import '../chat/chat.css'
import { useI18n } from '../i18n/useI18n'
import { usePageTitle } from '../shell/usePageTitle'
import type { MessageKey } from '../i18n/messages/en'
import { APPROVAL_CODE_LENGTH, cleanApprovalCode, outcomeOf, POLL_MS, remainingShare, RESEND_AFTER_MS } from './approval'
import './approval.css'

const RADIUS = 54
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

type Phase = 'wait' | 'code' | 'approved' | 'declined' | 'expired' | 'locked'

/** The heading of each phase, which also names the window. */
const HEADINGS: Record<Phase, MessageKey> = {
  wait: 'approval_wait.title',
  code: 'approval_wait.code_t',
  approved: 'approval_wait.ok_t',
  declined: 'approval_wait.no_t',
  expired: 'approval_wait.to_t',
  locked: 'approval_wait.lock_t',
}

/**
 * After the right password on a device the account has not used before, with Approve New Devices on:
 * the sign-in card is replaced by this wait. It polls until the chat answers, then asks for the 4-digit
 * code the chat shows (R-103), shows the time left, and can always be cancelled (leaving the page
 * cancels too, so the chat message does not stay live).
 */
export function ApprovalWait({ request, onApproved, onBack }: { request: ApprovalRequest; onApproved: (user: User) => void; onBack: () => void }) {
  const { t } = useI18n()
  const [phase, setPhase] = useState<Phase>('wait')
  const [now, setNow] = useState(() => Date.now())
  const [startedAt] = useState(() => Date.now())
  const [sentAt, setSentAt] = useState(() => Date.now())
  const [failure, setFailure] = useState<MessageKey | null>(null)
  const [resent, setResent] = useState(false)
  const [expiresAt, setExpiresAt] = useState(() => Date.parse(request.expires_at))
  const [attemptsLeft, setAttemptsLeft] = useState<number | null>(null)
  const [wrongs, setWrongs] = useState(0)
  const waiting = useRef(true)
  usePageTitle(t(HEADINGS[phase]))

  useEffect(() => {
    waiting.current = phase === 'wait' || phase === 'code'
  }, [phase])

  const active = phase === 'wait' || phase === 'code'

  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    let timer: number | undefined
    const poll = async () => {
      try {
        const state = await fetchApproval(request.request_id, controller.signal)
        const outcome = outcomeOf(state.status)
        setExpiresAt(Date.parse(state.expires_at))
        setAttemptsLeft(state.attempts_left)
        if (outcome === 'code') setPhase('code')
        if (outcome === 'declined' || outcome === 'expired') {
          setPhase(outcome)
          return
        }
        if (outcome === 'cancelled') {
          onBack()
          return
        }
      } catch (cause) {
        if (controller.signal.aborted) return
        // A request that is gone (already collected, unknown) cannot be waited for; other errors may be a short outage.
        if (cause instanceof ApiError && cause.status === 404) {
          setPhase('expired')
          return
        }
      }
      timer = window.setTimeout(() => void poll(), POLL_MS)
    }
    void poll()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [active, request.request_id, onBack])

  useEffect(() => {
    if (!active) return
    const tick = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(tick)
  }, [active])

  useEffect(() => {
    const leave = () => {
      if (waiting.current) navigator.sendBeacon(`${API_BASE}/auth/approval/${request.request_id}/cancel`)
    }
    window.addEventListener('pagehide', leave)
    return () => window.removeEventListener('pagehide', leave)
  }, [request.request_id])

  const cancel = () => {
    waiting.current = false
    void cancelApproval(request.request_id).finally(onBack)
  }
  const resend = () => {
    setFailure(null)
    resendApproval(request.request_id).then(
      () => {
        setSentAt(Date.now())
        setResent(true)
      },
      (cause: unknown) => setFailure(errorKey(cause)),
    )
  }

  const submitCode = (code: string) => {
    setFailure(null)
    submitApprovalCode(request.request_id, code).then(
      (user) => {
        waiting.current = false
        setPhase('approved')
        onApproved(user)
      },
      (cause: unknown) => {
        if (cause instanceof ApiError && cause.code === 'APPROVAL_CODE_LOCKED') {
          setPhase('locked')
        } else if (cause instanceof ApiError && cause.code === 'APPROVAL_CODE_WRONG') {
          setAttemptsLeft((n) => (n === null ? null : Math.max(0, n - 1)))
          setWrongs((n) => n + 1)
        } else if (cause instanceof ApiError && (cause.code === 'APPROVAL_NOT_PENDING' || cause.status === 404)) {
          setPhase('expired')
        } else {
          setFailure(errorKey(cause))
        }
      },
    )
  }

  if (phase === 'approved') {
    return (
      <>
        <span className="statusmark ok" aria-hidden="true">
          <Icon name="check" size={34} />
        </span>
        <h1 role="status">{t(HEADINGS[phase])}</h1>
        <p className="sub">{t('approval_wait.ok_x')}</p>
      </>
    )
  }
  if (phase === 'declined' || phase === 'expired' || phase === 'locked') {
    const declined = phase === 'declined'
    const locked = phase === 'locked'
    return (
      <>
        <span className={`statusmark ${declined || locked ? 'err' : 'warn'}`} aria-hidden="true">
          <Icon name={declined || locked ? 'alert' : 'clock'} size={34} />
        </span>
        <h1>{t(HEADINGS[phase])}</h1>
        <p className="sub">{t(declined ? 'approval_wait.no_x' : locked ? 'approval_wait.lock_x' : 'approval_wait.to_x')}</p>
        <div className="approval-actions">
          {(declined || locked) && (
            <Link className="btn primary lg block" to="/forgot">
              {t('approval_wait.reset')}
            </Link>
          )}
          <button type="button" className={declined || locked ? 'btn plain block lg' : 'btn primary block lg'} onClick={onBack}>
            {t('approval.back_to_sign_in')}
          </button>
        </div>
      </>
    )
  }

  const left = remainingShare(now, startedAt, expiresAt)
  return (
    <>
      {/* The code step needs the room for its field and buttons. */}
      <div className={phase === 'code' ? 'approval-ring small' : 'approval-ring'} aria-hidden="true">
        <svg viewBox="0 0 120 120">
          <circle className="track" cx="60" cy="60" r={RADIUS} fill="none" strokeWidth="6" />
          <circle
            className="left"
            cx="60"
            cy="60"
            r={RADIUS}
            fill="none"
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={CIRCUMFERENCE * (1 - left)}
            transform="rotate(-90 60 60)"
          />
        </svg>
        <div className="in">
          <Icon name="chat" size={phase === 'code' ? 32 : 44} />
        </div>
      </div>
      <h1>{t(HEADINGS[phase])}</h1>
      <p className="sub">
        {phase === 'code' ? t('approval_wait.code_x') : t(request.chat_name ? 'approval_wait.x' : 'approval_wait.x_unnamed', { name: request.chat_name ?? '' })}
      </p>
      <p className="callout approval-for">
        <Icon name="laptop" size={20} />
        <span>
          {t('approval_wait.for', { device: request.device_label })} · <span className="num">{request.ip}</span>
          <br />
          <span className="num" role="timer" aria-live="off">
            {t('approval_wait.remaining', { time: formatRemaining(expiresAt - now) })}
          </span>
        </span>
      </p>
      {phase === 'code' && <CodeForm key={wrongs} attemptsLeft={attemptsLeft} failed={wrongs > 0} onSubmit={submitCode} />}
      <div role="status">{resent && <p className="hint">{t('approval_wait.resent')}</p>}</div>
      <div role="alert">
        {failure && (
          <p className="hint err">
            <Icon name="alert" size={16} />
            {t(failure)}
          </p>
        )}
      </div>
      <div className="approval-actions">
        {phase === 'wait' && (
          <button type="button" className="btn tint block lg" disabled={now - sentAt < RESEND_AFTER_MS} onClick={resend}>
            <Icon name="refresh" size={18} />
            {t('approval_wait.resend')}
          </button>
        )}
        <button type="button" className="btn text block lg" onClick={cancel}>
          {t('approval_wait.cancel')}
        </button>
      </div>
    </>
  )
}

/** The 4-digit code the chat shows after Approve; submits itself on the fourth digit and says how many tries are left. */
function CodeForm({ attemptsLeft, failed, onSubmit }: { attemptsLeft: number | null; failed: boolean; onSubmit: (code: string) => void }) {
  const { t } = useI18n()
  const id = useId()
  const [code, setCode] = useState('')
  const change = (raw: string) => {
    const next = cleanApprovalCode(raw)
    setCode(next)
    if (next.length === APPROVAL_CODE_LENGTH) onSubmit(next)
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (code.length === APPROVAL_CODE_LENGTH) onSubmit(code)
  }
  return (
    <form className="field approval-code" onSubmit={submit}>
      <label htmlFor={id}>{t('approval_wait.code_label')}</label>
      <input
        id={id}
        className="input otp"
        value={code}
        onChange={(e) => change(e.target.value)}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={APPROVAL_CODE_LENGTH}
        autoFocus
        aria-invalid={failed || undefined}
      />
      {attemptsLeft !== null && <p className={failed ? 'hint err' : 'hint'}>{t(failed ? 'approval_wait.code_wrong' : 'approval_wait.code_tries', { n: attemptsLeft })}</p>}
      <button type="submit" className="btn primary block lg" disabled={code.length !== APPROVAL_CODE_LENGTH}>
        {t('approval_wait.code_go')}
      </button>
    </form>
  )
}
