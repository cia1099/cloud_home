import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { getChat, type ChatStatus } from '../api/chat'
import { providerName } from '../chat/model'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'

/** The Settings cell that opens Connect {provider}; its second line says whether a chat is connected. */
export function ChatCell() {
  const { t } = useI18n()
  const [status, setStatus] = useState<ChatStatus | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    getChat(controller.signal).then(setStatus, () => undefined)
    return () => controller.abort()
  }, [])

  const sub = !status
    ? null
    : !status.configured
      ? t('chat.cell_unset')
      : status.linked
        ? t('chat.cell_on', { name: status.chat_name ?? '' })
        : t(status.provider === 'line' ? 'chat.line_cell' : 'chat.cell')
  return (
    <div className="cell-list">
      <Link className="cell" to="/settings/chat">
        <span className="chat-cell-text">
          <span className="lbl">{status && status.provider !== 'none' ? t('chat.title', { provider: providerName(status.provider) }) : t('chat.title_generic')}</span>
          {sub && <span className="hint">{sub}</span>}
        </span>
        <Icon name="chevR" size={16} />
      </Link>
    </div>
  )
}
