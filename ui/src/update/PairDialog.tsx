import { useEffect, useRef, useState } from 'react'
import { createAdminPairing, fetchAdminChat, type AdminChat, type AdminPairing } from '../api/admin'
import type { ChatApp } from '../api/chat'
import { errorKey } from '../api/errors'
import { CopyRow } from '../chat/CopyRow'
import { appName, formatRemaining } from '../chat/model'
import { QrCode } from '../chat/QrCode'
import { useIsPhone } from '../chat/useIsPhone'
import { useNow } from '../chat/useNow'
import '../chat/chat.css'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import { useCopy } from '../copy/useCopy'

/** The box pushes nothing when someone pairs: while the dialog is open it asks for the administrators this often. */
export const PAIR_POLL_MS = 3000

/** "Pair an Administrator" for one app (design/chat-apps-spec.md section 6): the message `/pair CODE`, and for LINE the friend QR / button first. Closes itself, with a toast, when that app's administrator list grows. */
export function PairDialog({ password, app, knownIds, onPaired, onClose }: { password: string; app: ChatApp; knownIds: readonly string[]; onPaired: (chat: AdminChat, name: string) => void; onClose: () => void }) {
  const { t } = useI18n()
  const { copy: copyWith, manual } = useCopy()
  const phone = useIsPhone()
  const [pairing, setPairing] = useState<AdminPairing | null>(null)
  const [failed, setFailed] = useState<unknown>(null)
  const [attempt, setAttempt] = useState(0)
  const [expired, setExpired] = useState(false)
  const now = useNow(expired || !pairing)
  const known = useRef(knownIds)
  const paired = useRef(onPaired)
  useEffect(() => {
    paired.current = onPaired
  })
  const again = () => {
    setPairing(null)
    setExpired(false)
    setFailed(null)
    setAttempt((n) => n + 1)
  }
  const line = app === 'line'

  useEffect(() => {
    const controller = new AbortController()
    createAdminPairing(password, app).then(setPairing, (cause: unknown) => {
      if (controller.signal.aborted) return
      setFailed(cause)
    })
    return () => controller.abort()
  }, [password, app, attempt])

  const expiresAt = pairing ? Date.parse(pairing.expires_at) : 0
  useEffect(() => {
    if (!pairing || expired) return
    const controller = new AbortController()
    let busy = false
    const poll = async () => {
      if (busy || document.hidden) return
      busy = true
      try {
        const chat = await fetchAdminChat(password, controller.signal)
        const added = chat.apps.find((candidate) => candidate.app === app)?.admins.find((admin) => !known.current.includes(admin.id))
        if (added) paired.current(chat, added.label)
      } catch {
        // The next poll tries again; the code stays usable.
      } finally {
        busy = false
      }
    }
    const timer = window.setInterval(() => void poll(), PAIR_POLL_MS)
    const expiry = window.setTimeout(() => setExpired(true), Math.max(0, expiresAt - Date.now()))
    document.addEventListener('visibilitychange', poll)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      window.clearTimeout(expiry)
      document.removeEventListener('visibilitychange', poll)
    }
  }, [pairing, expired, expiresAt, password, app])

  const message = pairing ? `/pair ${pairing.code}` : ''
  return (
    <>
      <Dialog title={`${t('ad.chat_pair')} · ${appName(app)}`} onClose={onClose} sheet={phone}>
        <div className="au-pair-body">
          <p className="hint">{t('ad.pd_lead')}</p>
          {failed !== null && (
            <p className="callout err" role="alert">
              <Icon name="alert" size={18} />
              <span>{t(errorKey(failed))}</span>
            </p>
          )}
          {failed !== null && (
            <button type="button" className="btn primary" onClick={again}>
              {t('retry')}
            </button>
          )}
          {!pairing && failed === null && <div className="skeleton skeleton-list" role="status" aria-busy="true" aria-label={t('loading')}><div className="sk" /></div>}
          {pairing && (
            <>
              {line && pairing.friend_link && (
                <section className="au-pair-step">
                  <span className="n" aria-hidden="true">
                    1
                  </span>
                  <div className="au-pair-step-body">
                    <h3>{t('ad.pd_s1')}</h3>
                    {phone ? (
                      <a className="btn tint block" href={pairing.friend_link} target="_blank" rel="noreferrer">
                        <Icon name="share" size={18} />
                        {t('chat.line_add')}
                      </a>
                    ) : (
                      <div className="qrbox small">
                        <QrCode text={pairing.friend_link} label={t('chat.line_qr_alt')} />
                      </div>
                    )}
                  </div>
                </section>
              )}
              <section className="au-pair-step">
                {line && (
                  <span className="n" aria-hidden="true">
                    2
                  </span>
                )}
                <div className="au-pair-step-body">
                  <h3>{t('ad.pd_s2')}</h3>
                  <div className="cell-list chat-kv">
                    <CopyRow label={t('ad.pd_message')} value={message} mono onCopy={(button) => void copyWith(button, message, { text: t('chat.copied'), detail: t('ad.pd_message') })} />
                  </div>
                  {expired ? (
                    <p className="callout warn" role="status">
                      <Icon name="clock" size={18} />
                      <span>
                        <b>{t('chat.expired_t')}</b> {t('chat.expired_x')}
                      </span>
                    </p>
                  ) : (
                    <span className="num chat-timer" role="timer" aria-live="off">
                      {t('chat.valid', { time: formatRemaining(expiresAt - now) })}
                    </span>
                  )}
                  {line && phone && pairing.link && !expired && (
                    <a className="btn primary block" href={pairing.link} target="_blank" rel="noreferrer">
                      <Icon name="share" size={18} />
                      {t('ad.pd_send')}
                    </a>
                  )}
                </div>
              </section>
              <p className="hint">{t('ad.pd_only')}</p>
              {!expired && (
                <p className="callout acc" role="status">
                  <Icon name="spinner" size={18} className="spin" />
                  <span>{t('ad.pd_wait')}</span>
                </p>
              )}
            </>
          )}
          <div className="row-end">
            {expired && (
              <button type="button" className="btn primary" onClick={again}>
                {t('chat.new_code')}
              </button>
            )}
            <button type="button" className={expired ? 'btn plain' : phone ? 'btn primary' : 'btn tint'} onClick={onClose}>
              {t('ad.pd_done')}
            </button>
          </div>
        </div>
      </Dialog>
      {manual}
    </>
  )
}
