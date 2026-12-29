import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ApiError } from '../api/client'
import { errorKey } from '../api/errors'
import { checkForUpdate, fetchUpdateStatus, installUpdate } from '../api/update'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icon'
import { SettingsBack } from '../components/SettingsBack'
import { LoadError } from '../components/StateView'
import { joinSentences } from '../i18n/locale'
import { useI18n } from '../i18n/useI18n'
import { useOnline } from '../shell/useOnline'
import { useToast } from '../toast/useToast'
import { installerText } from '../update/installer'
import { reloadForUpdate } from '../update/reload'
import { UpdateSettingsGroup } from '../update/UpdateSettingsGroup'
import { useAdmin } from '../update/useAdmin'
import { useUpdateStatus } from '../update/useUpdateStatus'
import { isStale, safeNotesUrl } from '../update/version'
import '../update/update.css'

const POLL_MS = 2000
const WORKING: ReadonlySet<string> = new Set(['downloading', 'installing', 'restarting'])
const STEPS = ['downloading', 'installing', 'restarting'] as const
const STEP_LABEL = { downloading: 'up.step_dl', installing: 'up.ins', restarting: 'up.rst' } as const

type Tone = 'blue' | 'gray'
type Badge = 'tick' | 'bang' | null

function Hero({ tone = 'blue', badge = null, title, sub, children, action }: { tone?: Tone; badge?: Badge; title: string; sub: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="au-hero">
      <div className="au-hero-top">
        <span className={tone === 'gray' ? 'au-mark gray' : 'au-mark'} aria-hidden="true">
          <Icon name={tone === 'gray' ? 'update' : 'cloud'} size={36} />
          {badge && (
            <span className={badge === 'tick' ? 'au-ok' : 'au-bang'}>
              <Icon name={badge === 'tick' ? 'check' : 'alert'} size={14} />
            </span>
          )}
        </span>
        <div className="au-hero-tx">
          <h2>{title}</h2>
          <p>{sub}</p>
        </div>
        {action && <div className="au-act">{action}</div>}
      </div>
      {children}
    </div>
  )
}

function Skeleton() {
  const { t } = useI18n()
  return (
    <div className="au-hero" role="status" aria-busy="true" aria-label={t('loading')}>
      <div className="au-hero-top">
        <span className="au-mark gray" aria-hidden="true" />
        <div className="au-hero-tx">
          <span className="au-sk" style={{ width: '60%' }} />
          <span className="au-sk" style={{ width: '40%' }} />
        </div>
      </div>
    </div>
  )
}

/** System Update (R-111): version, what is available, Check and Install for every member; the settings are read-only until the administrator password is entered. */
export function SystemUpdatePage() {
  const { t, date, locale } = useI18n()
  const toast = useToast()
  const online = useOnline()
  const { status, error, refresh, setStatus } = useUpdateStatus()
  const { access, requestUnlock } = useAdmin()
  const [action, setAction] = useState<'check' | 'install' | null>(null)
  const [confirm, setConfirm] = useState<'install' | 'force' | null>(null)
  // The install was accepted here (or one is running): follow it until the new version answers.
  const [following, setFollowing] = useState(false)
  // The box stopped answering while following: it is restarting.
  const [away, setAway] = useState(false)
  const [rolledBack, setRolledBack] = useState(false)
  const wasAway = useRef(false)

  const working = status !== null && (WORKING.has(status.phase) || following)

  useEffect(() => {
    if (!working) return
    let stopped = false
    const poll = () => {
      fetchUpdateStatus().then(
        (next) => {
          if (stopped) return
          setStatus(next)
          setAway(false)
          if (!WORKING.has(next.phase)) {
            setFollowing(false)
            // Back on the old version with nothing failed to report: the new one did not start and the box went back.
            setRolledBack(wasAway.current && next.phase !== 'failed' && !isStale(__APP_VERSION__, next.current_version))
            wasAway.current = false
          }
        },
        () => {
          if (stopped) return
          wasAway.current = true
          setAway(true)
        },
      )
    }
    const timer = window.setInterval(poll, POLL_MS)
    return () => {
      stopped = true
      window.clearInterval(timer)
    }
  }, [working, setStatus])

  const fail = useCallback((cause: unknown) => toast({ text: t(errorKey(cause)) }), [t, toast])

  const check = () => {
    setAction('check')
    checkForUpdate()
      .then(setStatus, fail)
      .finally(() => setAction(null))
  }

  const install = (password: string | null) => {
    setAction('install')
    setRolledBack(false)
    installUpdate(password === null ? null : { password })
      .then((next) => {
        setStatus(next)
        setFollowing(true)
      })
      .catch((cause: unknown) => {
        // Someone else was first, or transfers started meanwhile: show what the box says now.
        if (cause instanceof ApiError && (cause.code === 'UPDATE_IN_PROGRESS' || cause.code === 'UPDATE_TRANSFERS_ACTIVE')) refresh()
        else fail(cause)
      })
      .finally(() => setAction(null))
  }

  const forceInstall = async () => {
    if (access.state !== 'unlocked' && !(await requestUnlock('force'))) return
    setConfirm('force')
  }

  if (status === null) {
    return (
      <div className="page">
        <SettingsBack />
        <h1 className="h1">{t('up.title')}</h1>
        {error ? <LoadError error={error} onRetry={refresh} /> : <Skeleton />}
      </div>
    )
  }

  const { available } = status
  const current = status.current_version
  const installing = action === 'install'
  const notes = available ? safeNotesUrl(available.notes_url) : null
  const busyTransfers = status.busy_transfers
  const canAct = online && action === null
  // The box does not open administration to this caller at all: say whom to ask instead of offering a password sheet.
  const refused = access.state === 'disabled' || access.state === 'remote'

  let hero: ReactNode
  if (!status.enabled) {
    hero = <Hero tone="gray" title={t('up.off')} sub={t('up.off_x')} />
  } else if (isStale(__APP_VERSION__, current)) {
    hero = (
      <Hero
        badge="tick"
        title={t('update.done', { v: current })}
        sub={installerText(t, status.last_installed_by, { member: 'up.done_x', chat: 'up.done_chat', auto: 'up.done_auto' })}
        action={
          <button type="button" className="btn primary lg" onClick={() => reloadForUpdate(current)}>
            {t('update.reload')}
          </button>
        }
      />
    )
  } else if (working) {
    const version = available?.version ?? current
    const step = away ? 2 : Math.max(0, STEPS.indexOf(status.phase as (typeof STEPS)[number]))
    hero = (
      <Hero title={t('up.working', { v: version })} sub={away ? t('update.updating_text') : t('up.keep')}>
        <div className="au-prog-wrap">
          <div className="upd-indet" role="progressbar" aria-label={t('up.working', { v: version })} />
          <div className="au-prog-row">
            <span>{t(STEP_LABEL[STEPS[step] ?? 'downloading'])}</span>
            <span>
              {current} → {version}
            </span>
          </div>
        </div>
        <ol className="upd-steps">
          {STEPS.map((name, i) => (
            <li key={name} className={i < step ? 'done' : i === step ? 'now' : ''} aria-current={i === step ? 'step' : undefined}>
              <span className="n" aria-hidden="true">
                {i < step ? <Icon name="check" size={14} /> : i + 1}
              </span>
              {t(STEP_LABEL[name])}
            </li>
          ))}
        </ol>
        <p className="au-fine">{installerText(t, status.started_by, { member: 'up.by', chat: 'up.by_chat', auto: 'up.by_auto' })}</p>
      </Hero>
    )
  } else if (status.phase === 'failed' || rolledBack) {
    hero = (
      <Hero
        badge="bang"
        title={t('up.fail')}
        sub={t('up.fail_x')}
        action={
          <button type="button" className="btn primary" disabled={!canAct} onClick={() => (available ? setConfirm('install') : check())}>
            {t('retry')}
          </button>
        }
      />
    )
  } else if (status.phase === 'checking' || action === 'check') {
    hero = (
      <Hero
        title={t('up.checking')}
        sub={t('up.checking_x', { v: current })}
        action={<span role="status" aria-label={t('up.checking')}><Icon name="spinner" size={24} className="spin upd-spin" /></span>}
      />
    )
  } else if (available) {
    hero = (
      <Hero
        title={t('up.avail', { v: available.version })}
        sub={t('up.avail_x', { v: current })}
        action={
          <button type="button" className="btn primary lg" disabled={!canAct || busyTransfers > 0} onClick={() => setConfirm('install')}>
            {t('up.install')}
          </button>
        }
      >
        <div className="au-path" aria-hidden="true">
          <span className="n">{current}</span>
          <span className="ln" />
          <span className="n to">{available.version}</span>
        </div>
      </Hero>
    )
  } else if (status.last_error !== null) {
    hero = (
      <Hero
        badge="bang"
        title={t('up.err')}
        sub={t('up.err_x')}
        action={
          <button type="button" className="btn primary" disabled={!canAct} onClick={check}>
            {t('retry')}
          </button>
        }
      />
    )
  } else {
    hero = (
      <Hero
        badge="tick"
        title={t('up.uptodate')}
        sub={status.last_checked_at ? t('up.version_checked', { v: current, t: date(status.last_checked_at) }) : t('up.version', { v: current })}
        action={
          <button type="button" className="btn plain" disabled={!canAct} onClick={check}>
            {t('up.check')}
          </button>
        }
      />
    )
  }

  const idle = status.enabled && !working && !isStale(__APP_VERSION__, current)
  return (
    <div className="page">
      <SettingsBack />
      <h1 className="h1">{t('up.title')}</h1>
      {hero}
      {!online && idle && (
        <p className="au-note acc" role="status">
          <Icon name="wifioff" size={18} />
          <span className="grow">{t('up.offline_x')}</span>
        </p>
      )}
      {idle && available && busyTransfers > 0 && status.phase !== 'failed' && (
        <div className="au-note" role="status">
          <Icon name="alert" size={18} />
          <div className="grow">
            <div>
              <b>{t('up.busy_t')}</b> {t('up.busy_x', { n: busyTransfers })}
            </div>
            <button type="button" className="btn plain" disabled={!canAct || refused} onClick={() => void forceInstall()}>
              <Icon name="lock" size={16} />
              {t('up.busy_force')}
            </button>
            <span className="au-fine">{t(refused ? 'up.locked' : 'up.busy_force_hint')}</span>
          </div>
        </div>
      )}
      {idle && available && notes && (
        <div className="au-card">
          <h3>{t('up.whats_new')}</h3>
          <a className="au-link" href={notes} target="_blank" rel="noopener noreferrer">
            {t('up.notes_link')}
            <Icon name="chevR" size={12} />
          </a>
        </div>
      )}
      {status.enabled && <UpdateSettingsGroup settings={status.settings} onSaved={setStatus} />}
      <p className="au-fine">
        {joinSentences(locale, [t('up.covers'), status.last_installed_at ? installerText(t, status.last_installed_by, { member: 'up.last', chat: 'up.last_chat', auto: 'up.last_auto' }, { date: date(status.last_installed_at) }) : ''])}
      </p>

      {confirm === 'install' && available && <InstallDialog version={available.version} onCancel={() => setConfirm(null)} onConfirm={() => { setConfirm(null); install(null) }} busy={installing} />}
      {confirm === 'force' && available && access.state === 'unlocked' && (
        <Dialog title={t('up.force_t')} alert onClose={() => setConfirm(null)}>
          <p className="hint">{t('up.force_x', { n: busyTransfers })}</p>
          <div className="row-end">
            <button type="button" className="btn plain" autoFocus onClick={() => setConfirm(null)}>
              {t('files.cancel')}
            </button>
            <button
              type="button"
              className="btn danger"
              onClick={() => {
                setConfirm(null)
                install(access.password)
              }}
            >
              {t('up.force_go')}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}

function InstallDialog({ version, busy, onCancel, onConfirm }: { version: string; busy: boolean; onCancel: () => void; onConfirm: () => void }) {
  const { t } = useI18n()
  return (
    <Dialog title={t('up.confirm_t', { v: version })} alert onClose={onCancel}>
      <p className="hint">{t('up.confirm_x')}</p>
      <div className="row-end">
        <button type="button" className="btn plain" autoFocus onClick={onCancel}>
          {t('files.cancel')}
        </button>
        <button type="button" className="btn primary" disabled={busy} onClick={onConfirm}>
          {t('up.install_short')}
        </button>
      </div>
    </Dialog>
  )
}
