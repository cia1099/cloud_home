import { useState } from 'react'
import type { ChatLink } from '../api/chat'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import { useCopy } from '../copy/useCopy'
import { CopyRow } from './CopyRow'
import { formatRemaining, groupCode, startMessage } from './model'
import { QrCode } from './QrCode'
import { useIsPhone } from './useIsPhone'
import { useNow } from './useNow'

/** Connect Telegram (R-091): one step, the code rides in the link, so there is nothing to type. */
export function TelegramConnect({ link, expired, expiresAt, onNewCode }: { link: ChatLink; expired: boolean; expiresAt: number; onNewCode: () => void }) {
  const { t } = useI18n()
  const { copy: copyWith, manual } = useCopy()
  const phone = useIsPhone()
  const [showQr, setShowQr] = useState(false)
  const [touched, setTouched] = useState(false)
  const now = useNow(expired)

  const bot = `@${link.bot_username}`
  const copy = (button: HTMLElement, value: string, what: string) => {
    setTouched(true)
    void copyWith(button, value, { text: t('chat.copied'), detail: what })
  }
  const qr = (
    <div className="chat-qr">
      <div className="qrbox">
        <QrCode text={link.link} label={t('chat.qr_alt')} dim={expired} />
        {expired && (
          <div className="ov" role="status">
            <div>
              <Icon name="clock" size={32} />
              <br />
              {t('chat.expired_t')}
            </div>
          </div>
        )}
      </div>
      <div className="chat-valid">
        {expired ? (
          <p className="callout warn" role="status">
            <Icon name="clock" size={18} />
            <span>{t('chat.expired_x')}</span>
          </p>
        ) : (
          <span className="num" role="timer" aria-live="off">
            {t('chat.valid', { time: formatRemaining(expiresAt - now) })}
          </span>
        )}
        <button type="button" className={expired ? 'btn primary' : 'btn text'} onClick={onNewCode}>
          {t('chat.new_code')}
        </button>
      </div>
    </div>
  )
  const open = (
    <a className={phone ? 'btn primary lg block' : 'btn tint'} href={link.link} target="_blank" rel="noreferrer" onClick={() => setTouched(true)}>
      <Icon name="share" size={18} />
      {t('chat.open')}
    </a>
  )

  return (
    <>
      {touched && !expired && (
        <p className="callout acc" role="status">
          <Icon name="spinner" size={18} className="spin" />
          <span>{t('chat.waiting')}</span>
        </p>
      )}
      {phone ? (
        <section className="chat-phone">
          {!expired && (
            <>
              {open}
              <p className="hint">{t('chat.open_hint')}</p>
            </>
          )}
          {!expired && !showQr && (
            <button type="button" className="btn text" onClick={() => setShowQr(true)}>
              {t('chat.show_qr')}
            </button>
          )}
          {(showQr || expired) && qr}
        </section>
      ) : (
        <section className="chat-pair">
          {qr}
          <div className="chat-steps">
            <ol>
              {(['chat.step1', 'chat.step2', 'chat.step3'] as const).map((key, i) => (
                <li key={key}>
                  <span className="n" aria-hidden="true">
                    {i + 1}
                  </span>
                  <span>{t(key)}</span>
                </li>
              ))}
            </ol>
            {!expired && open}
          </div>
        </section>
      )}
      {!expired && (
      <section>
        <h2 className="group-label">{t('chat.cant_scan')}</h2>
        <p className="hint chat-manual">{t('chat.manual')}</p>
        <div className="cell-list chat-kv">
          <CopyRow label={t('chat.bot')} value={bot} onCopy={(button) => copy(button, bot, t('chat.bot'))} />
          <CopyRow label={t('chat.code')} value={groupCode(link.code)} mono onCopy={(button) => copy(button, link.code, t('chat.code'))} />
          <CopyRow label={t('chat.msg')} value={startMessage(link.code)} onCopy={(button) => copy(button, startMessage(link.code), t('chat.msg'))} />
        </div>
        <p className="hint chat-private">
          <Icon name="info" size={14} />
          {t('chat.private_only')}
        </p>
      </section>
      )}
      {manual}
    </>
  )
}
