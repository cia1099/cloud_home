import { useCallback, useEffect, useState } from 'react'
import { adminRefusal, checkAdminChat, fetchAdminChat, isPasswordError, unpairAdmin, type AdminChat } from '../api/admin'
import { errorKey } from '../api/errors'
import { providerName } from '../chat/model'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import { useToast } from '../toast/useToast'
import { PairDialog } from './PairDialog'
import { QuotaCard } from './QuotaCard'
import { useAdmin } from './useAdmin'

/** The report site's Telegram guide (R-119): where a new bot token goes and how the box recovers. */
export const TELEGRAM_GUIDE_URL = 'https://report.cia1099.cloudns.ch/setup/telegram/'
/** The same for LINE (R-068). */
export const LINE_GUIDE_URL = 'https://report.cia1099.cloudns.ch/setup/line/'

/** The "Chat" group of the Administration page (R-119, R-068): status, last check and Check Now, members connected, unreachable members, the monthly LINE allowance, and the paired administrators with Pair and Unpair. Renders nothing while loading or when no chat is set up. */
export function ChatGroup({ password }: { password: string }) {
  const { t, date, locale } = useI18n()
  const toast = useToast()
  const { recheck } = useAdmin()
  const [chat, setChat] = useState<AdminChat | null>(null)
  const [checking, setChecking] = useState(false)
  const [pairing, setPairing] = useState(false)
  const [unpairing, setUnpairing] = useState<{ id: string; name: string } | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchAdminChat(password, controller.signal).then(setChat, (cause: unknown) => {
      if (controller.signal.aborted) return
      if (isPasswordError(cause) || adminRefusal(cause)) recheck()
    })
    return () => controller.abort()
  }, [password, recheck])

  const check = useCallback(() => {
    setChecking(true)
    checkAdminChat(password)
      .then(setChat, (cause: unknown) => {
        if (isPasswordError(cause) || adminRefusal(cause)) recheck()
        else toast({ text: t(errorKey(cause)) })
      })
      .finally(() => setChecking(false))
  }, [password, recheck, toast, t])

  const paired = useCallback(
    (fresh: AdminChat, name: string) => {
      setChat(fresh)
      setPairing(false)
      toast({ text: t('ad.chat_pair_toast', { name }) })
    },
    [toast, t],
  )

  if (!chat || chat.state === 'off') return null
  const since = chat.state_since ? date(chat.state_since) : ''
  const line = chat.provider === 'line'
  const provider = providerName(line ? 'line' : 'telegram')
  const agent = chat.bot_username ? t(line ? 'ad.chat_agent_line' : 'ad.chat_agent_tg', { id: `@${chat.bot_username}` }) : null
  const names = new Intl.ListFormat(locale, { type: 'conjunction' }).format(chat.unreachable_members)
  const checkButton = (
    <button type="button" className="btn text" disabled={checking} onClick={check}>
      {checking && <Icon name="spinner" size={16} className="spin" />}
      {t('ad.chat_check')}
    </button>
  )

  return (
    <section className="au-chat" aria-labelledby="ad-chat">
      <div className="au-gl">
        <h2 id="ad-chat" className="group-label">
          {t('ad.chat')}
        </h2>
      </div>
      {chat.state === 'credentials_rejected' && (
        <p className="au-note err" role="alert">
          <Icon name="alert" size={18} />
          <span className="grow">
            <b>{t(line ? 'ad.chat_rej_t_line' : 'ad.chat_rej_t')}</b>
            <span>{t(line ? 'ad.chat_rej_x_line' : 'ad.chat_rej_x')}</span>
            <a className="btn text" href={line ? LINE_GUIDE_URL : TELEGRAM_GUIDE_URL} target="_blank" rel="noopener noreferrer" aria-label={`${t(line ? 'ad.chat_help_line' : 'ad.chat_help')} (${t('ho.ext')})`}>
              <Icon name="external" size={16} />
              {t(line ? 'ad.chat_help_line' : 'ad.chat_help')}
            </a>
          </span>
        </p>
      )}
      {chat.state === 'temporary_failure' && (
        <p className="au-note" role="status">
          <Icon name="wifioff" size={18} />
          <span className="grow">{t('ad.chat_tmp', { since, provider })}</span>
        </p>
      )}
      <div className="cell-list">
        <div className="cell">
          <span className="au-chat-id">
            <span className="lbl">{chat.agent_name ?? provider}</span>
            {agent && <span className="hint">{agent}</span>}
          </span>
          <span className={chat.state === 'credentials_rejected' ? 'chip err' : 'chip ok'}>
            <Icon name={chat.state === 'credentials_rejected' ? 'alert' : 'check'} size={12} />
            {t(chat.state === 'credentials_rejected' ? 'ad.chat_paused' : 'ad.chat_ok')}
          </span>
        </div>
        <div className="cell">
          <span className="hint">{chat.last_checked_at ? t('ad.chat_checked', { time: date(chat.last_checked_at) }) : t('ad.chat_never_checked')}</span>
          {checkButton}
        </div>
        <div className="cell">
          <span className="lbl">{t('ad.chat_members')}</span>
          <span className="num">{t('ad.chat_members_v', { n: chat.members_connected, m: chat.members_total })}</span>
        </div>
      </div>
      {chat.unreachable_members.length > 0 && (
        <p className="au-note" role="status">
          <Icon name="alert" size={18} />
          <span className="grow">
            <b>{t('ad.chat_unra_t')}</b>
            <span>{t(line ? 'ad.chat_unra_x_line' : 'ad.chat_unra_x_tg', { names })}</span>
          </span>
        </p>
      )}
      <div className="au-gl">
        <h3 className="group-label">{t('ad.chat_admins')}</h3>
      </div>
      <ul className="cell-list">
        {chat.admins.map((admin) => (
          <li key={admin.id} className="cell">
            <span className="au-chat-id">
              <span className="lbl">{admin.label}</span>
              {admin.masked_name !== admin.label && <span className="hint">{admin.masked_name}</span>}
            </span>
            {admin.unreachable && (
              <span className="chip warn">
                <Icon name="alert" size={12} />
                {t('ad.chat_unreach')}
              </span>
            )}
            <button type="button" className="ibtn" aria-label={`${t('ad.chat_unpair')}: ${admin.label}`} onClick={() => setUnpairing({ id: admin.id, name: admin.label })}>
              <Icon name="more" size={20} />
            </button>
          </li>
        ))}
        <li className="cell">
          <button type="button" className="btn text au-pair" onClick={() => setPairing(true)}>
            <Icon name="plus" size={18} />
            <span>
              {t('ad.chat_pair')}
              <span className="hint">{t('ad.chat_pair_s')}</span>
            </span>
          </button>
        </li>
      </ul>
      <p className="hint">{t('ad.chat_admins_x')}</p>
      {chat.admins.some((admin) => admin.unreachable) && <p className="hint">{t('ad.chat_unreach_x')}</p>}
      {chat.quota && <QuotaCard quota={chat.quota} onCheck={check} checking={checking} />}
      {pairing && <PairDialog password={password} provider={line ? 'line' : 'telegram'} knownIds={chat.admins.map((admin) => admin.id)} onPaired={paired} onClose={() => setPairing(false)} />}
      {unpairing && (
        <ConfirmDialog
          title={t('ad.chat_unpair_t', { name: unpairing.name })}
          text={t('ad.chat_unpair_x', { name: unpairing.name, provider })}
          confirmLabel={t('ad.chat_unpair')}
          onConfirm={() =>
            unpairAdmin(password, unpairing.id)
              .then(() => fetchAdminChat(password))
              .then(
                (fresh) => {
                  setChat(fresh)
                  toast({ text: t('ad.chat_unpair_toast', { name: unpairing.name }) })
                },
                (cause: unknown) => {
                  if (isPasswordError(cause) || adminRefusal(cause)) recheck()
                  else toast({ text: t(errorKey(cause)) })
                },
              )
          }
          onClose={() => setUnpairing(null)}
        />
      )}
    </section>
  )
}
