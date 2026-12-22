import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { getChat, visibleApps, type ChatOverview } from '../api/chat'
import { appName } from '../chat/model'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'

/** The Settings cell that opens Chat Apps; its second line names what is connected. */
export function ChatCell() {
  const { t, locale } = useI18n()
  const [overview, setOverview] = useState<ChatOverview | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    getChat(controller.signal).then(setOverview, () => undefined)
    return () => controller.abort()
  }, [])

  const apps = overview ? visibleApps(overview) : []
  const connected = apps.filter((status) => status.linked).map((status) => appName(status.app))
  const sub = !overview
    ? null
    : apps.length === 0
      ? t('chat.cell_unset')
      : connected.length > 0
        ? t('chat.cell_on', { apps: new Intl.ListFormat(locale, { type: 'conjunction' }).format(connected) })
        : t('chat.cell')
  return (
    <div className="cell-list">
      <Link className="cell" to="/settings/chat">
        <span className="chat-cell-text">
          <span className="lbl">{t('ap.title')}</span>
          {sub && <span className="hint">{sub}</span>}
        </span>
        <Icon name="chevR" size={16} />
      </Link>
    </div>
  )
}
