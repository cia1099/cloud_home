import { useEffect, useRef, useState } from 'react'
import { Fragment } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import '../photos/photos.css'
import '../collections/collections.css'
import { Icon, type IconName } from '../components/Icon'
import { DropTip } from '../files/DropTip'
import { useDropTarget } from '../files/useDropTarget'
import { useI18n } from '../i18n/useI18n'
import type { MessageKey } from '../i18n/messages/en'
import { useSession } from '../session/useSession'
import { useStreamStatus } from '../sse/useEventStream'
import { AdminProvider } from '../update/AdminProvider'
import { UpdateDot } from '../update/UpdateDot'
import { UpdateProvider } from '../update/UpdateProvider'
import { UpdateWatcher } from '../update/UpdateWatcher'
import { ImportSheet } from '../takeout/ImportSheet'
import { UploadPanel } from '../upload/UploadPanel'
import { UploadProvider } from '../upload/UploadProvider'
import { ChatUnlinkedNotice } from './ChatUnlinkedNotice'
import { lastPath, modeOf, rememberRoute, type Mode } from './mode'
import { OfflineNoteContext } from './offlineNote'
import { useOnline } from './useOnline'
import { useReturnToRow } from './useReturnToRow'

interface NavItem {
  to: string
  icon: IconName
  label: MessageKey
  /** A shorter word for the 76 px icon rail, where the label does not fit. */
  short?: MessageKey
  /** Shown in the phone tab bar; the others live inside Settings there. */
  tab: boolean
  /** Only in the phone tab bar: on larger screens the mode switch does this job. */
  tabOnly?: boolean
  /** Listed under a group heading in the sidebar (and never in the tab bar). */
  group?: MessageKey
  /** Matches only its own path, not the screens below it. */
  end?: boolean
}

// System Update and Administration are in the sidebar for every signed-in member; Administration explains itself when the box refuses the caller.
const DRIVE_NAV: NavItem[] = [
  { to: '/files', icon: 'folder', label: 'nav.files', tab: true },
  { to: '/photos', icon: 'image', label: 'nav.photos', tab: true, tabOnly: true },
  { to: '/shared', icon: 'share', label: 'nav.shared', tab: true },
  { to: '/trash', icon: 'trash', label: 'nav.trash', tab: true },
  { to: '/storage', icon: 'drive', label: 'nav.storage', tab: false },
  { to: '/settings', icon: 'sliders', label: 'nav.settings', tab: true },
  { to: '/update', icon: 'update', label: 'nav.update', tab: false, group: 'nav.system' },
  { to: '/admin', icon: 'shield', label: 'nav.admin', short: 'nav.admin_short', tab: false, group: 'nav.system' },
]

// Photos: the three tabs, the Library group, the upload settings and System Update; the phone tab bar swaps the group for one Library entry.
const PHOTOS_NAV: NavItem[] = [
  { to: '/photos', icon: 'image', label: 'nav.photos', tab: true, end: true },
  { to: '/photos/albums', icon: 'albums', label: 'nav.albums', tab: true },
  { to: '/photos/explore', icon: 'compass', label: 'nav.explore', tab: true },
  { to: '/photos/library', icon: 'library', label: 'nav.library', tab: true, tabOnly: true },
  { to: '/photos/library/favorites', icon: 'heart', label: 'nav.favorites', tab: false, group: 'nav.library' },
  { to: '/photos/library/hidden', icon: 'eyeOff', label: 'nav.hidden', tab: false, group: 'nav.library' },
  { to: '/photos/library/duplicates', icon: 'copy', label: 'nav.duplicates', tab: false, group: 'nav.library' },
  { to: '/photos/library/largest', icon: 'sort', label: 'nav.largest', tab: false, group: 'nav.library' },
  { to: '/settings#photos', icon: 'sliders', label: 'nav.photo_settings', tab: false },
  { to: '/update', icon: 'update', label: 'nav.update', tab: false },
]

/** Screens a phone reaches through Settings: its tab stays marked there. */
const UNDER_SETTINGS = ['/storage', '/update', '/admin']

/** One entry of the sidebar or tab bar. In the sidebar, Files is also a drop target: dragged items go to the root of the drive. */
function NavEntry({ item, className, dropRoot, tabs }: { item: NavItem; className: string; dropRoot: boolean; tabs: boolean }) {
  const { t } = useI18n()
  const drop = useDropTarget({ id: null, name: t('nav.files') })
  const target = dropRoot && item.to === '/files'
  const { pathname } = useLocation()
  if (tabs && item.to === '/settings' && UNDER_SETTINGS.includes(pathname)) {
    return (
      <Link to={item.to} draggable={false} aria-current="true">
        <Icon name={item.icon} size={22} />
        <span>{t(item.label)}</span>
        <UpdateDot />
      </Link>
    )
  }
  return (
    <NavLink to={item.to} end={item.end} draggable={false} aria-label={item.short ? t(item.label) : undefined} className={target && drop.over === 'ok' ? `${className} drop-ok` : className} {...(target ? drop.props : {})}>
      <Icon name={item.icon} size={22} />
      <span className={item.short ? 'nlong' : undefined}>{t(item.label)}</span>
      {item.short && <span className="nshort">{t(item.short)}</span>}
      {(tabs ? item.to === '/settings' : item.to === '/update') && <UpdateDot />}
      {target && <DropTip over={drop.over} name={t('nav.files')} at={drop.at} />}
    </NavLink>
  )
}

function NavItems({ className, mode, tabs = false }: { className: string; mode: Mode; tabs?: boolean }) {
  const { t } = useI18n()
  let items: NavItem[]
  if (mode === 'photos') {
    items = [...PHOTOS_NAV, { to: lastPath('drive'), icon: 'drive', label: 'mode.drive', tab: true, tabOnly: true }]
  } else items = DRIVE_NAV
  const shown = items.filter((item) => (tabs ? item.tab : !item.tabOnly))
  return shown.map((item, i) => (
    <Fragment key={item.label}>
      {!tabs && item.group && shown[i - 1]?.group !== item.group && <div className="navgroup">{t(item.group)}</div>}
      <NavEntry item={item} className={className} dropRoot={!tabs && mode === 'drive'} tabs={tabs} />
    </Fragment>
  ))
}

/** Drive | Photos: one control that changes what the whole sidebar shows, remembered per device. */
function ModeSwitch({ mode }: { mode: Mode }) {
  const { t } = useI18n()
  const navigate = useNavigate()
  return (
    <div className="mode" role="group" aria-label={t('mode.label')}>
      {(['drive', 'photos'] as const).map((value) => (
        <button key={value} type="button" aria-pressed={mode === value} onClick={() => mode !== value && void navigate(lastPath(value))}>
          <Icon name={value === 'drive' ? 'drive' : 'image'} size={16} />
          <span>{t(value === 'drive' ? 'mode.drive' : 'mode.photos')}</span>
        </button>
      ))}
    </div>
  )
}

/** Sign out at the foot of the sidebar and icon rail, so it is one click away on every screen of the app. */
function SignOutButton() {
  const { t } = useI18n()
  const { signOut } = useSession()
  const [busy, setBusy] = useState(false)
  return (
    <button
      type="button"
      className="navi signout"
      disabled={busy}
      onClick={() => {
        setBusy(true)
        void signOut()
      }}
    >
      <Icon name="logout" size={22} />
      <span>{t('auth.sign_out')}</span>
    </button>
  )
}

/** Sidebar (desktop), icon rail (tablet) or tab bar (phone) around the routed content. */
export function AppShell() {
  const { t, locale } = useI18n()
  const online = useOnline()
  const stream = useStreamStatus()
  const { pathname } = useLocation()
  const mode = modeOf(pathname)
  const [offlineNote, setOfflineNote] = useState<string | null>(null)
  const { session } = useSession()
  const account = session.phase === 'authed' ? session.user.id : null
  useEffect(() => {
    if (account) rememberRoute(pathname, account)
  }, [pathname, account])
  const content = useRef<HTMLDivElement>(null)
  const followLink = useReturnToRow(content)
  return (
    <UploadProvider>
    <AdminProvider>
    <UpdateProvider>
    <div className="app">
      <a className="skip" href="#content">
        {t('a11y.skip')}
      </a>
      <nav className="side" aria-label={t('nav.main')}>
        <div className="brand">
          <span className="logo" aria-hidden="true">
            <Icon name="cloud" size={18} />
          </span>
          <span>{t('app.name')}</span>
        </div>
        <ModeSwitch mode={mode} />
        <NavItems className="navi" mode={mode} />
        <SignOutButton />
      </nav>
      <div className="main">
        {!online && (
          <div className="strip offline" role="status">
            <Icon name="wifioff" size={16} />
            {offlineNote ?? t('offline.strip')}
          </div>
        )}
        {online && stream === 'reconnecting' && (
          <div className="strip live" role="status">
            <Icon name="spinner" size={14} className="spin" />
            {t('sse.reconnecting')}
          </div>
        )}
        <ChatUnlinkedNotice />
        <div id="content" className="content" tabIndex={-1} ref={content} onClickCapture={followLink}>
          {/* Place names come from the server in the UI language: changing it loads the page again. */}
          <OfflineNoteContext value={setOfflineNote}>
            <Outlet key={locale} />
          </OfflineNoteContext>
        </div>
      </div>
      <nav className="tabs" aria-label={t('nav.main')}>
        <NavItems className="" mode={mode} tabs />
      </nav>
      <UploadPanel />
      <ImportSheet />
      <UpdateWatcher />
    </div>
    </UpdateProvider>
    </AdminProvider>
    </UploadProvider>
  )
}
