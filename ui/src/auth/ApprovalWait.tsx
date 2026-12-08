import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { cancelApproval, fetchApproval, resendApproval, type ApprovalRequest, type User } from '../api/auth'
import { API_BASE, ApiError } from '../api/client'
import { errorKey } from '../api/errors'
import { Icon } from '../components/Icon'
import { formatRemaining } from '../chat/model'
import '../chat/chat.css'
import { useI18n } from '../i18n/useI18n'
import type { MessageKey } from '../i18n/messages/en'
import { outcomeOf, POLL_MS, remainingShare, RESEND_AFTER_MS } from './approval'
import './approval.css'

const RADIUS = 54
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

type Phase = 'wait' | 'approved' | 'declined' | 'expired'

/**
 * After the right password on a device the account has not used before, with Approve New Devices on:
 * the sign-in card is replaced by this wait. It polls until the chat answers, shows the time left, and
 * can always be cancelled (leaving the page cancels too, so the chat message does not stay live).
 */
export function ApprovalWait({ request, onApproved, onBack }: { request: ApprovalRequest; onApproved: (user: User) => void; onBack: () => void }) {
  const { t } = useI18n()
  const [phase, setPhase] = useState<Phase>('wait')
  const [now, setNow] = useState(() => Date.now())
  const [startedAt] = useState(() => Date.now())
  const [sentAt, setSentAt] = useState(() => Date.now())
  const [failure, setFailure] = useState<MessageKey | null>(null)
  const [resent, setResent] = useState(false)
  const waiting = useRef(true)
  const expiresAt = Date.parse(request.expires_at)

  useEffect(() => {
    waiting.current = phase === 'wait'
  }, [phase])

  useEffect(() => {
    if (phase !== 'wait') return
    const controller = new AbortController()
    let timer: number | undefined
    const poll = async () => {
      try {
        const state = await fetchApproval(request.request_id, controller.signal)
        const outcome = outcomeOf(state.status)
        if (outcome === 'approved' && state.user) {
          setPhase('approved')
          onApproved(state.user)
          return
        }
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
  }, [phase, request.request_id, onApproved, onBack])

  useEffect(() => {
    if (phase !== 'wait') return
    const tick = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(tick)
  }, [phase])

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

  if (phase === 'approved') {
    return (
      <>
        <span className="statusmark ok" aria-hidden="true">
          <Icon name="check" size={34} />
        </span>
        <h1 role="status">{t('approval_wait.ok_t')}</h1>
        <p className="sub">{t('approval_wait.ok_x')}</p>
      </>
    )
  }
  if (phase === 'declined' || phase === 'expired') {
    const declined = phase === 'declined'
    return (
      <>
        <span className={`statusmark ${declined ? 'err' : 'warn'}`} aria-hidden="true">
          <Icon name={declined ? 'alert' : 'clock'} size={34} />
        </span>
        <h1>{t(declined ? 'approval_wait.no_t' : 'approval_wait.to_t')}</h1>
        <p className="sub">{t(declined ? 'approval_wait.no_x' : 'approval_wait.to_x')}</p>
        <div className="approval-actions">
          {declined && (
            <Link className="btn primary lg block" to="/forgot">
              {t('approval_wait.reset')}
            </Link>
          )}
          <button type="button" className={declined ? 'btn plain block lg' : 'btn primary block lg'} onClick={onBack}>
            {t('approval.back_to_sign_in')}
          </button>
        </div>
      </>
    )
  }

  const left = remainingShare(now, startedAt, expiresAt)
  return (
    <>
      <div className="approval-ring" aria-hidden="true">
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
          <Icon name="chat" size={44} />
        </div>
      </div>
      <h1>{t('approval_wait.title')}</h1>
      <p className="sub">{t(request.chat_name ? 'approval_wait.x' : 'approval_wait.x_unnamed', { name: request.chat_name ?? '' })}</p>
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
        <button type="button" className="btn tint block lg" disabled={now - sentAt < RESEND_AFTER_MS} onClick={resend}>
          <Icon name="refresh" size={18} />
          {t('approval_wait.resend')}
        </button>
        <button type="button" className="btn text block lg" onClick={cancel}>
          {t('approval_wait.cancel')}
        </button>
      </div>
    </>
  )
}
