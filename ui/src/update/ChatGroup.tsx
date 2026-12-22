import { useEffect, useState } from 'react'
import { adminRefusal, fetchAdminChat, isPasswordError, type AdminChat } from '../api/admin'
import { providerName } from '../chat/model'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import { useAdmin } from './useAdmin'

/** The report site's Telegram guide (R-119): where a new bot token goes and how the box recovers. */
export const TELEGRAM_GUIDE_URL = 'https://report.cia1099.cloudns.ch/setup/telegram/'

/** The "Chat" group of the Administration page (R-119): a notice when the bot token (Telegram) or channel access token (LINE) was rejected or the provider cannot be reached, and the paired admins. Renders nothing while loading or when no chat is set up. */
export function ChatGroup({ password }: { password: string }) {
  const { t, date } = useI18n()
  const { recheck } = useAdmin()
  const [chat, setChat] = useState<AdminChat | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchAdminChat(password, controller.signal).then(setChat, (cause: unknown) => {
      if (controller.signal.aborted) return
      if (isPasswordError(cause) || adminRefusal(cause)) recheck()
    })
    return () => controller.abort()
  }, [password, recheck])

  if (!chat || chat.state === 'off') return null
  const since = chat.state_since ? date(chat.state_since) : ''
  const line = chat.provider === 'line'

  return (
    <section aria-labelledby="ad-chat">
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
            {!line && (
              <a className="btn text" href={TELEGRAM_GUIDE_URL} target="_blank" rel="noopener noreferrer" aria-label={`${t('ad.chat_help')} (${t('ho.ext')})`}>
                <Icon name="external" size={16} />
                {t('ad.chat_help')}
              </a>
            )}
          </span>
        </p>
      )}
      {chat.state === 'temporary_failure' && (
        <p className="au-note" role="status">
          <Icon name="wifioff" size={18} />
          <span className="grow">{t('ad.chat_tmp', { since, provider: providerName(line ? 'line' : 'telegram') })}</span>
        </p>
      )}
      {chat.admins.length > 0 && (
        <ul className="cell-list">
          {chat.admins.map((admin) => (
            <li key={admin.id} className="cell">
              <span className="lbl">{admin.label}</span>
              {admin.unreachable && (
                <span className="chip warn">
                  <Icon name="alert" size={12} />
                  {t('ad.chat_unreach')}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {chat.admins.some((admin) => admin.unreachable) && <p className="hint">{t('ad.chat_unreach_x')}</p>}
    </section>
  )
}
