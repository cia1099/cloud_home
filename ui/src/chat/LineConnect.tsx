import { useState } from 'react'
import type { ChatLink, ChatStage } from '../api/chat'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import { useToast } from '../toast/useToast'
import { CopyRow } from './CopyRow'
import { formatRemaining, groupCode } from './model'
import { QrCode } from './QrCode'
import { useIsPhone } from './useIsPhone'
import { useNow } from './useNow'

/**
 * Connect LINE (R-068; design/chat-apps-spec.md section 4): LINE has no start parameter, so two steps: add the Official Account as a friend
 * (desktop: the QR of the permanent friend link; phone: Add as Friend), then send the one-time code as a message (desktop: the code as text;
 * phone: Send Code in LINE opens the chat with it filled in). Both phone buttons are always enabled: the person may already be a friend.
 * `stage` comes from the box's follow event: `awaiting_code` marks step 1 done and step 2 current; `chat_in_use` explains the refusal (the QR stays usable).
 */
export function LineConnect({ link, stage, expired, expiresAt, onNewCode }: { link: ChatLink; stage: ChatStage | null; expired: boolean; expiresAt: number; onNewCode: () => void }) {
  const { t } = useI18n()
  const toast = useToast()
  const phone = useIsPhone()
  const [showQr, setShowQr] = useState(false)
  const [touched, setTouched] = useState(false)
  const now = useNow(expired)
  const friend = stage === 'awaiting_code'

  const friendLink = link.friend_link ?? ''
  const account = `@${link.bot_username}`
  const copy = (value: string, what: string) => {
    setTouched(true)
    void navigator.clipboard.writeText(value).then(
      () => toast({ text: t('chat.copied'), detail: what }),
      () => toast({ text: t('error.UNKNOWN') }),
    )
  }
  const qr = (
    <div className="chat-qr">
      <div className="qrbox">
        <QrCode text={friendLink} label={t('chat.line_qr_alt')} />
      </div>
    </div>
  )
  const codeCard = (
    <div className="chat-code">
      <span className={expired ? 'code expired' : 'code'} aria-label={link.code.split('').join(' ')}>
        {groupCode(link.code, ' ')}
      </span>
      {!expired && (
        <button type="button" className="ibtn" aria-label={t('chat.copy', { what: t('chat.code') })} onClick={() => copy(link.code, t('chat.code'))}>
          <Icon name="copy" size={20} />
        </button>
      )}
    </div>
  )
  const validity = expired ? (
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
  )

  return (
    <>
      {touched && !expired && (
        <p className="callout acc" role="status">
          <Icon name="spinner" size={18} className="spin" />
          <span>{t('chat.line_waiting')}</span>
        </p>
      )}
      {stage === 'chat_in_use' && (
        <p className="callout err" role="alert">
          <Icon name="alert" size={18} />
          <span>
            <b>{t('chat.line_inuse_t')}</b> {t('chat.line_inuse_x')}
          </span>
        </p>
      )}
      <section className={friend ? 'chat-step done' : 'chat-step'}>
        <span className="n" aria-hidden="true">
          1
        </span>
        <div className="chat-step-body">
          <h2>{t('chat.line_s1')}</h2>
          {friend && (
            <span className="chip ok">
              <Icon name="check" size={13} />
              {t('chat.line_added')}
            </span>
          )}
          <p className="hint">{t(phone ? 'chat.line_s1_x_phone' : 'chat.line_s1_x')}</p>
          {phone ? (
            <>
              <a className={friend ? 'btn tint lg block' : 'btn primary lg block'} href={friendLink} target="_blank" rel="noreferrer">
                <Icon name="share" size={18} />
                {t('chat.line_add')}
              </a>
              {!showQr && (
                <button type="button" className="btn text" onClick={() => setShowQr(true)}>
                  {t('chat.show_qr')}
                </button>
              )}
              {showQr && qr}
            </>
          ) : (
            <div className="chat-friend">
              {qr}
              <a className="btn tint" href={friendLink} target="_blank" rel="noreferrer">
                <Icon name="share" size={18} />
                {t('chat.line_open_pc')}
              </a>
            </div>
          )}
        </div>
      </section>
      <section className={friend ? 'chat-step current' : 'chat-step'}>
        <span className="n" aria-hidden="true">
          2
        </span>
        <div className="chat-step-body">
          <h2>{t('chat.line_s2')}</h2>
          <p className="hint">{t('chat.line_s2_x')}</p>
          {codeCard}
          <div className="chat-valid">
            {validity}
            <button type="button" className={expired ? 'btn primary' : 'btn text'} onClick={onNewCode}>
              {t('chat.new_code')}
            </button>
          </div>
          {phone && !expired && (
            <>
              <a className="btn primary lg block" href={link.link} target="_blank" rel="noreferrer" onClick={() => setTouched(true)}>
                <Icon name="share" size={18} />
                {t('chat.line_send')}
              </a>
              <p className="hint">{t('chat.line_send_hint')}</p>
            </>
          )}
        </div>
      </section>
      <p className="hint chat-private">
        <Icon name="info" size={14} />
        {t('chat.line_one2one')}
      </p>
      <section>
        <h2 className="group-label">{t('chat.cant_scan')}</h2>
        <div className="cell-list chat-kv">
          <CopyRow label={t('chat.line_account')} value={account} onCopy={() => copy(account, t('chat.line_account'))} />
        </div>
        <p className="hint chat-manual">{t('chat.line_account_x')}</p>
      </section>
    </>
  )
}
