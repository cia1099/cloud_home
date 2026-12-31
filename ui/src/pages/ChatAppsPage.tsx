import { useCallback, useState } from 'react'
import { Link } from 'react-router'
import { fetchMe } from '../api/auth'
import { getChat, unlinkChat, visibleApps, type ChatApp, type ChatAppStatus } from '../api/chat'
import { ApiError } from '../api/client'
import { errorKey } from '../api/errors'
import { appName } from '../chat/model'
import '../chat/chat.css'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Icon, type IconName } from '../components/Icon'
import { LoadError, StateView } from '../components/StateView'
import { useRemote } from '../data/useRemote'
import type { MessageKey } from '../i18n/messages/en'
import { formatDateOnly, formatDay, joinSentences } from '../i18n/locale'
import { useI18n } from '../i18n/useI18n'
import { useSession } from '../session/useSession'
import { ApproveSwitch } from '../settings/ApproveSwitch'
import { useOnline } from '../shell/useOnline'
import { useToast } from '../toast/useToast'
import { BackLink } from '../components/BackLink'
import { usePageTitle } from '../shell/usePageTitle'

const load = (signal: AbortSignal) => getChat(signal)

/** Settings → Chat Apps (R-068, design/chat-apps-spec.md section 3): one card per app that is on, each with one verb, then Approve New Devices. */
export function ChatAppsPage() {
  const { t, locale } = useI18n()
  usePageTitle(t('ap.title'))
  const toast = useToast()
  const online = useOnline()
  const { session, setUser } = useSession()
  const { state, reload } = useRemote(load)
  const [unlinking, setUnlinking] = useState<ChatApp | null>(null)

  const unlinked = useCallback(
    (app: ChatApp) => {
      toast({ text: t('ap.toast_unl', { app: appName(app) }) })
      reload()
      // The last unlink turns Approve New Devices off on the server.
      fetchMe().then(setUser, () => undefined)
    },
    [toast, t, reload, setUser],
  )

  const apps = state.status === 'ready' ? visibleApps(state.data) : []
  const others = (app: ChatApp) => apps.filter((other) => other.linked && other.app !== app).map((other) => appName(other.app))
  const approvalOn = session.phase === 'authed' && session.user.approve_new_devices
  // A missing drive and offline look and read the same on every page; other failures name what did not load.
  const cutOff = state.status === 'error' && state.error instanceof ApiError && (state.error.code === 'DRIVE_UNAVAILABLE' || state.error.code === 'NETWORK')

  return (
    <div className="page chat-page">
      <BackLink />
      <header className="chat-head">
        <h1 className="h1">{t('ap.title')}</h1>
        {apps.length > 0 && <p className="hint">{t('ap.lead')}</p>}
      </header>
      {state.status === 'loading' && (
        <div className="skeleton skeleton-list" role="status" aria-busy="true" aria-label={t('loading')}>
          <div className="sk" />
          <div className="sk" />
        </div>
      )}
      {state.status === 'error' && cutOff && <LoadError error={state.error} onRetry={reload} />}
      {state.status === 'error' && !cutOff && (
        <StateView icon="alert" tone="err" title={t('ap.err')} text={t(errorKey(state.error))}>
          <button type="button" className="btn primary" onClick={reload}>
            {t('retry')}
          </button>
        </StateView>
      )}
      {state.status === 'ready' && apps.length === 0 && <StateView icon="info" tone="gray" title={t('ap.none_t')} text={t('ap.none_x')} />}
      {state.status === 'ready' && apps.length > 0 && (
        <>
          {state.data.all_unreachable && (
            <p className="callout warn" role="status">
              <Icon name="alert" size={18} />
              <span>
                <b>{t('ap.unr_t')}</b> {joinSentences(locale, [t('ap.unr_x'), approvalOn ? t('ap.unr_x2') : ''])}
              </span>
            </p>
          )}
          {apps.map((status) => (
            <AppCard key={status.app} status={status} online={online} onUnlink={() => setUnlinking(status.app)} />
          ))}
          <ApproveSwitch linked={apps.some((status) => status.linked)} disabled={!online} />
          <ul className="chat-benefits">
            {(['chat.benefit1', 'chat.benefit2', 'chat.benefit3'] as const).map((key) => (
              <li key={key}>
                <Icon name="check" size={16} />
                {t(key)}
              </li>
            ))}
          </ul>
        </>
      )}
      {unlinking && (
        <ConfirmDialog
          title={t('ap.unl_t', { app: appName(unlinking) })}
          text={[
            others(unlinking).length > 0 ? t('ap.unl_more', { app: appName(unlinking), others: new Intl.ListFormat(locale, { type: 'conjunction' }).format(others(unlinking)) }) : t('ap.unl_last'),
            t(unlinking === 'line' ? 'ap.unl_n.line' : 'ap.unl_n.tg'),
          ]}
          confirmLabel={t('ap.unlink')}
          onConfirm={() =>
            unlinkChat(unlinking).then(
              () => unlinked(unlinking),
              (cause: unknown) => toast({ text: t(errorKey(cause)) }),
            )
          }
          onClose={() => setUnlinking(null)}
        />
      )}
    </div>
  )
}

const WARNING_KEYS = {
  low: { title: 'ap.qw_low_t', text: 'ap.qw_low_x' },
  reserve_only: { title: 'ap.qw_only_t', text: 'ap.qw_only_x' },
  used_up: { title: 'ap.qw_out_t', text: 'ap.qw_out_x' },
} as const satisfies Record<string, { title: MessageKey; text: MessageKey }>

/** One chat app: its tile, name, state chip, what is known about the link, and the one action (Connect or Unlink). */
function AppCard({ status, online, onUnlink }: { status: ChatAppStatus; online: boolean; onUnlink: () => void }) {
  const { t, locale } = useI18n()
  const name = appName(status.app)
  const line = status.app === 'line'
  const paused = status.enabled && status.state === 'credentials_rejected'
  const unreachable = status.enabled && status.linked && status.unreachable
  const bot = status.bot_username ? (line && status.agent_name ? `${status.agent_name} (@${status.bot_username})` : `@${status.bot_username}`) : null
  const id = `chat-app-${status.app}`
  const sub = status.linked
    ? t('ap.sub_on', { name: status.chat_name ?? '', date: status.linked_at ? formatDateOnly(locale, status.linked_at) : '' })
    : status.bot_username
      ? t(line ? 'ad.chat_agent_line' : 'ad.chat_agent_tg', { id: `@${status.bot_username}` })
      : null
  const chip: { cls: string; icon: IconName; key: MessageKey } = !status.enabled
    ? { cls: 'chip', icon: 'minus', key: 'ap.chip_off' }
    : paused
      ? { cls: 'chip warn', icon: 'alert', key: 'ad.chat_paused' }
      : unreachable
        ? { cls: 'chip warn', icon: 'alert', key: 'ap.chip_unr' }
        : status.linked
          ? { cls: 'chip ok', icon: 'check', key: 'chat.linked_t' }
          : { cls: 'chip', icon: 'minus', key: 'ap.not_linked' }
  const note = !status.enabled
    ? t('ap.off_x', { app: name })
    : paused
      ? t('ap.paused_x', { app: name })
      : unreachable
        ? t(line ? 'ap.unr_x.line' : 'ap.unr_x.tg')
        : null

  const warning = status.enabled && status.linked ? status.quota_warning : null

  const verb = !(status.linked || status.enabled) ? null : status.linked ? (
    <button type="button" className="btn dng-tint" disabled={!online} aria-label={`${t('ap.unlink')}: ${name}`} onClick={onUnlink}>
      {t('ap.unlink')}
    </button>
  ) : online ? (
    <Link className="btn primary" aria-label={`${t('ap.connect')}: ${name}`} to={`/settings/chat/${status.app}`}>
      {t('ap.connect')}
    </Link>
  ) : (
    <button type="button" className="btn primary" disabled aria-label={`${t('ap.connect')}: ${name}`}>
      {t('ap.connect')}
    </button>
  )

  return (
    <section className="cell-list chat-app" aria-labelledby={id}>
      <div className="cell chat-linked">
        <span className="mark acc" aria-hidden="true">
          <Icon name="chat" size={22} />
        </span>
        <div className="chat-who">
          <h2 id={id} className="lbl">
            {name}
          </h2>
          {sub && <span className="hint">{sub}</span>}
          {status.linked && bot && <span className="hint">{t(line ? 'chat.line_with' : 'chat.tg_with', { bot })}</span>}
        </div>
        <div className="chat-act">
          <span className={chip.cls}>
            <Icon name={chip.icon} size={13} />
            {t(chip.key)}
          </span>
          {verb}
        </div>
      </div>
      {note && <p className="chat-app-note hint">{note}</p>}
      {warning && (
        <p className="callout warn chat-app-quota" role="status">
          <Icon name="alert" size={18} />
          <span>
            <b>{t(WARNING_KEYS[warning.level].title)}</b> {t(WARNING_KEYS[warning.level].text, { date: formatDay(locale, warning.resets_at) })}
          </span>
        </p>
      )}
    </section>
  )
}
