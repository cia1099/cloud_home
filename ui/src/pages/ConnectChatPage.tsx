import { useCallback } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router'
import { CHAT_APPS, type ChatApp } from '../api/chat'
import { appName } from '../chat/model'
import { LineConnect } from '../chat/LineConnect'
import { TelegramConnect } from '../chat/TelegramConnect'
import { useChatConnect } from '../chat/useChatConnect'
import '../chat/chat.css'
import { Icon } from '../components/Icon'
import { LoadError } from '../components/StateView'
import { useI18n } from '../i18n/useI18n'
import { useToast } from '../toast/useToast'
import { BackLink } from '../components/BackLink'
import { usePageTitle } from '../shell/usePageTitle'

/** `/settings/chat/:app`: connect one chat app (R-091 Telegram, R-068 LINE) with a QR code and a one-time code; returns to Chat Apps once the box sees the link. */
export function ConnectChatPage() {
  const { app } = useParams()
  const known = CHAT_APPS.find((candidate) => candidate === app)
  return known ? <Connect app={known} /> : <Navigate to="/settings/chat" replace />
}

function Connect({ app }: { app: ChatApp }) {
  const { t } = useI18n()
  const toast = useToast()
  const navigate = useNavigate()
  const onLinked = useCallback(() => {
    toast({ text: t('ap.toast_conn', { app: appName(app) }) })
    void navigate('/settings/chat', { replace: true })
  }, [toast, t, navigate, app])
  usePageTitle(t('chat.title', { provider: appName(app) }))
  const { view, expired, expiresAt, reload } = useChatConnect(app, onLinked)

  if (view.kind === 'unavailable') return <Navigate to="/settings/chat" replace />
  return (
    <div className="page chat-page">
      <BackLink to="/settings/chat" label={t('ap.title')} />
      <header className="chat-head">
        <h1 className="h1">{t('chat.title', { provider: appName(app) })}</h1>
        <p className="hint">{t(app === 'line' ? 'chat.line_lead' : 'chat.lead')}</p>
      </header>
      {view.kind === 'loading' && (
        <div className="skeleton skeleton-list" role="status" aria-busy="true" aria-label={t('loading')}>
          <div className="sk" />
          <div className="sk" />
        </div>
      )}
      {view.kind === 'error' && <LoadError error={view.error} onRetry={reload} />}
      {view.kind === 'link' && view.status.state === 'credentials_rejected' && (
        <p className="callout warn" role="status">
          <Icon name="alert" size={18} />
          <span>{t('ap.paused_x', { app: appName(app) })}</span>
        </p>
      )}
      {view.kind === 'link' &&
        (app === 'line' ? (
          <LineConnect link={view.link} stage={view.status.stage} expired={expired} expiresAt={expiresAt} onNewCode={reload} />
        ) : (
          <TelegramConnect link={view.link} expired={expired} expiresAt={expiresAt} onNewCode={reload} />
        ))}
    </div>
  )
}
