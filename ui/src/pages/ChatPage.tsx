import { useCallback, useState } from 'react'
import { Link } from 'react-router'
import { disconnectChat, type ChatLink, type ChatStatus } from '../api/chat'
import { errorKey } from '../api/errors'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Icon } from '../components/Icon'
import { LoadError, StateView } from '../components/StateView'
import { CopyRow } from '../chat/CopyRow'
import { LineConnect } from '../chat/LineConnect'
import { QrCode } from '../chat/QrCode'
import { formatRemaining, groupCode, providerName, startMessage } from '../chat/model'
import { useChatConnect } from '../chat/useChatConnect'
import { useIsPhone } from '../chat/useIsPhone'
import { useNow } from '../chat/useNow'
import '../chat/chat.css'
import { useI18n } from '../i18n/useI18n'
import { useToast } from '../toast/useToast'

/** Connect the box's chat app (R-091 Telegram, R-068 LINE): a QR code and a one-time code that link this account to a chat with the bot or Official Account. */
export function ChatPage() {
  const { t } = useI18n()
  const toast = useToast()
  const { view, expired, expiresAt, reload } = useChatConnect(
    useCallback(
      (provider) => toast({ text: t('chat.connected_toast', { provider: providerName(provider) }) }),
      [toast, t],
    ),
  )
  const provider = view.kind === 'link' ? view.link.provider : view.kind === 'linked' && view.status.provider !== 'none' ? view.status.provider : null

  return (
    <div className="page chat-page">
      <Link className="chat-back" to="/settings">
        <Icon name="chevL" size={16} />
        {t('settings.title')}
      </Link>
      <header className="chat-head">
        <h1 className="h1">{provider ? t('chat.title', { provider: providerName(provider) }) : t('chat.title_generic')}</h1>
        {provider && <p className="hint">{t(provider === 'line' ? 'chat.line_lead' : 'chat.lead')}</p>}
      </header>
      {view.kind === 'loading' && (
        <div className="skeleton skeleton-list" role="status" aria-busy="true" aria-label={t('loading')}>
          <div className="sk" />
          <div className="sk" />
        </div>
      )}
      {view.kind === 'error' && <LoadError error={view.error} onRetry={reload} />}
      {view.kind === 'off' && <StateView icon="info" tone="gray" title={t('chat.off_t')} text={t('chat.off_x')} />}
      {(view.kind === 'link' || view.kind === 'linked') && provider && view.status.state === 'credentials_rejected' && (
        <p className="callout warn" role="status">
          <Icon name="alert" size={18} />
          <span>
            <b>{t('chat.paused_t')}</b> {t('chat.paused_x', { provider: providerName(provider) })}
          </span>
        </p>
      )}
      {view.kind === 'link' &&
        (view.link.provider === 'line' ? (
          <LineConnect link={view.link} stage={view.status.stage} expired={expired} expiresAt={expiresAt} onNewCode={reload} />
        ) : (
          <Connect link={view.link} expired={expired} expiresAt={expiresAt} onNewCode={reload} />
        ))}
      {view.kind === 'linked' && (
        <Linked
          status={view.status}
          onDisconnected={() => {
            toast({ text: t('chat.disconnected_toast', { provider: providerName(view.status.provider === 'line' ? 'line' : 'telegram') }) })
            reload()
          }}
          onError={(cause) => toast({ text: t(errorKey(cause)) })}
        />
      )}
    </div>
  )
}

function Connect({ link, expired, expiresAt, onNewCode }: { link: ChatLink; expired: boolean; expiresAt: number; onNewCode: () => void }) {
  const { t } = useI18n()
  const toast = useToast()
  const phone = useIsPhone()
  const [showQr, setShowQr] = useState(false)
  const [touched, setTouched] = useState(false)
  const now = useNow(expired)

  const bot = `@${link.bot_username}`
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
          <CopyRow label={t('chat.bot')} value={bot} onCopy={() => copy(bot, t('chat.bot'))} />
          <CopyRow label={t('chat.code')} value={groupCode(link.code)} mono onCopy={() => copy(link.code, t('chat.code'))} />
          <CopyRow label={t('chat.msg')} value={startMessage(link.code)} onCopy={() => copy(startMessage(link.code), t('chat.msg'))} />
        </div>
        <p className="hint chat-private">
          <Icon name="info" size={14} />
          {t('chat.private_only')}
        </p>
      </section>
      )}
    </>
  )
}

function Linked({ status, onDisconnected, onError }: { status: ChatStatus; onDisconnected: () => void; onError: (cause: unknown) => void }) {
  const { t, date } = useI18n()
  const line = status.provider === 'line'
  const [confirming, setConfirming] = useState(false)
  return (
    <>
      <section className="cell-list">
        <div className="cell chat-linked">
          <span className="mark ok" aria-hidden="true">
            <Icon name="check" size={28} />
          </span>
          <div className="chat-who">
            <span className="lbl">{status.chat_name}</span>
            {line && status.agent_name && <span className="hint">{t('chat.line_with', { bot: status.bot_username ? `${status.agent_name} (@${status.bot_username})` : status.agent_name })}</span>}
            {status.linked_at && <span className="hint">{t('chat.since', { date: date(status.linked_at) })}</span>}
          </div>
          <span className="chip ok">
            <Icon name="check" size={13} />
            {t('chat.linked_t')}
          </span>
        </div>
      </section>
      {status.unreachable && (
        <p className="chat-note" role="alert">
          <Icon name="alert" size={18} />
          <span>{t(line ? 'chat.line_unreachable' : 'chat.unreachable')}</span>
        </p>
      )}
      <p className="hint">{t('chat.masked_note')}</p>
      <ul className="chat-benefits">
        {(['chat.benefit1', 'chat.benefit2', 'chat.benefit3'] as const).map((key) => (
          <li key={key}>
            <Icon name="check" size={16} />
            {t(key)}
          </li>
        ))}
      </ul>
      <div>
        <button type="button" className="btn plain danger-text" onClick={() => setConfirming(true)}>
          {t('chat.disconnect')}
        </button>
      </div>
      {confirming && (
        <ConfirmDialog
          title={t('chat.disc_t', { provider: providerName(line ? 'line' : 'telegram') })}
          text={line ? `${t('chat.disc_x')} ${t('chat.line_disc_n')}` : t('chat.disc_x')}
          confirmLabel={t('chat.disconnect')}
          onConfirm={() => disconnectChat().then(onDisconnected, onError)}
          onClose={() => setConfirming(false)}
        />
      )}
    </>
  )
}
