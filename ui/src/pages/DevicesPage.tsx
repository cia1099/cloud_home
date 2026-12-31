import { useEffect, useMemo, useState } from 'react'
import { getChat } from '../api/chat'
import { ApiError } from '../api/client'
import { listSessions, markSessionsSeen, signOutOthers, signOutSession, type DeviceSession } from '../api/devices'
import { errorKey } from '../api/errors'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Icon } from '../components/Icon'
import { ListSkeleton, LoadError } from '../components/StateView'
import { useRemote } from '../data/useRemote'
import { INTL_TAGS } from '../i18n/locale'
import type { MessageKey } from '../i18n/messages/en'
import { useI18n } from '../i18n/useI18n'
import { currentFirst, isActiveNow, relativeTime } from '../settings/devices'
import '../settings/devices.css'
import { ApproveSwitch } from '../settings/ApproveSwitch'
import { useOnline } from '../shell/useOnline'
import { useToast } from '../toast/useToast'
import { BackLink } from '../components/BackLink'
import { usePageTitle } from '../shell/usePageTitle'

const METHODS: Record<string, MessageKey> = { password: 'devices.method.password', google: 'devices.method.google', apple: 'devices.method.apple' }

/**
 * The sessions and, for Approve New Devices, the chat apps, so that both arrive (and come back) together. `chat` is null when it
 * cannot be read, and the group is then absent; a missing drive fails the whole load, so the page asks again.
 */
async function load(signal: AbortSignal) {
  const [sessions, chat] = await Promise.all([
    listSessions(signal),
    getChat(signal).catch((error: unknown) => {
      if (signal.aborted || (error instanceof ApiError && error.code === 'DRIVE_UNAVAILABLE')) throw error
      return null
    }),
  ])
  return { sessions, chat }
}

/** Settings → Devices (R-094): where this account is signed in, and who must approve a new device. */
export function DevicesPage() {
  const { t } = useI18n()
  usePageTitle(t('devices.title'))
  const online = useOnline()
  const { state, reload } = useRemote(load)
  const [removed, setRemoved] = useState<string[]>([])
  const [confirming, setConfirming] = useState(false)
  const toast = useToast()
  const ready = state.status === 'ready'

  // Seeing the list is what clears the other sessions' "Not you?" flag (R-103); a failure only means it stays until it expires.
  useEffect(() => {
    if (ready) markSessionsSeen().catch(() => undefined)
  }, [ready])

  const sessions = useMemo(() => (state.status === 'ready' ? currentFirst(state.data.sessions).filter((s) => !removed.includes(s.id)) : []), [state, removed])
  const others = sessions.filter((s) => !s.is_current)

  const signOut = (session: DeviceSession) =>
    signOutSession(session.id).then(
      () => {
        setRemoved((ids) => [...ids, session.id])
        toast({ text: t('devices.signed_out', { device: session.device_label }) })
      },
      (cause: unknown) => {
        toast({ text: t(errorKey(cause)) })
        reload()
      },
    )

  return (
    <div className="page devices-page">
      <BackLink />
      <header className="chat-head">
        <h1 className="h1">{t('devices.title')}</h1>
        <p className="hint">{t('devices.lead')}</p>
      </header>
      {!online && (
        <p className="callout warn" role="status">
          <Icon name="wifioff" size={18} />
          <span>{t('devices.offline')}</span>
        </p>
      )}
      {state.status === 'loading' && <ListSkeleton />}
      {state.status === 'error' && <LoadError error={state.error} onRetry={reload} />}
      {state.status === 'ready' && (
        <>
          <section className="cell-list" aria-label={t('devices.title')}>
            {sessions.map((session) => (
              <SessionRow key={session.id} session={session} disabled={!online} onSignOut={() => void signOut(session)} />
            ))}
          </section>
          {others.length > 0 && (
            <div>
              <button type="button" className="btn dng-tint" disabled={!online} onClick={() => setConfirming(true)}>
                {t('devices.signout_others')}
              </button>
            </div>
          )}
          {state.data.chat && <ApproveSection linked={state.data.chat.apps.some((app) => app.linked)} disabled={!online} />}
        </>
      )}
      {confirming && (
        <ConfirmDialog
          title={t(others.length === 1 ? 'devices.so_t.one' : 'devices.so_t.other', { n: others.length })}
          text={t('devices.so_x')}
          confirmLabel={t('devices.sign_out')}
          onConfirm={() =>
            signOutOthers().then(
              (result) => {
                setRemoved((ids) => [...ids, ...others.map((s) => s.id)])
                toast({ text: t(result.signed_out === 1 ? 'devices.so_all_toast.one' : 'devices.so_all_toast.other', { n: result.signed_out }) })
              },
              (cause: unknown) => {
                toast({ text: t(errorKey(cause)) })
                reload()
              },
            )
          }
          onClose={() => setConfirming(false)}
        />
      )}
    </div>
  )
}

function SessionRow({ session, disabled, onSignOut }: { session: DeviceSession; disabled: boolean; onSignOut: () => void }) {
  const { t, locale, date } = useI18n()
  const [now] = useState(() => Date.now())
  const method = METHODS[session.auth_method]
  const icon = session.device_kind === 'computer' ? 'laptop' : 'phone'
  const activity = isActiveNow(session, now)
    ? t('devices.active_now')
    : t('devices.last_active', { when: relativeTime(INTL_TAGS[locale], session.last_seen_at, now) })
  return (
    <div className="cell dev-row">
      <span className="dev-ico" aria-hidden="true">
        <Icon name={icon} size={20} />
      </span>
      <span className="dev-text">
        <span className="lbl">{session.device_label}</span>
        <span className="hint">
          <span className="num">{session.ip}</span> · {activity}
          {session.is_current && method ? ` · ${t('devices.via', { method: t(method) })}` : ''}
        </span>
        <span className="hint">{t('devices.signed_in', { date: date(session.created_at) })}</span>
        {session.is_new && !session.is_current && (
          <span className="dev-new">
            <span className="chip warn">{t('devices.new_chip')}</span>
            <span className="hint">{t('devices.not_you')}</span>
          </span>
        )}
      </span>
      {session.is_current ? (
        <span className="chip acc">{t('devices.this')}</span>
      ) : (
        <button type="button" className="btn dng-tint" disabled={disabled} onClick={onSignOut}>
          {t('devices.sign_out')}
        </button>
      )}
    </div>
  )
}

/** The Approve New Devices group: what new sign-ins do, and the switch. */
function ApproveSection({ linked, disabled }: { linked: boolean; disabled: boolean }) {
  const { t } = useI18n()
  return (
    <section>
      <p className="hint dev-alerts">{t(linked ? 'devices.alerts_on' : 'devices.alerts_off')}</p>
      <ApproveSwitch linked={linked} disabled={disabled} showLink />
    </section>
  )
}
