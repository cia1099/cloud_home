import { useEffect } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { Icon, type IconName } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import type { MessageKey } from '../i18n/messages/en'
import { useStreamStatus } from '../sse/useEventStream'
import { AdminProvider } from '../update/AdminProvider'
import { UpdateWatcher } from '../update/UpdateWatcher'
import { useAdmin } from '../update/useAdmin'
import { UploadPanel } from '../upload/UploadPanel'
import { UploadProvider } from '../upload/UploadProvider'
import { lastPath, modeOf, rememberRoute, type Mode } from './mode'
import { useOnline } from './useOnline'

interface NavItem {
  to: string
  icon: IconName
  label: MessageKey
  /** Shown in the phone tab bar; the others live inside Settings there. */
  tab: boolean
  /** Only in the phone tab bar: on larger screens the mode switch does this job. */
  tabOnly?: boolean
}

// Administration is added for callers the box lets in (see useAdmin).
const DRIVE_NAV: NavItem[] = [
  { to: '/files', icon: 'folder', label: 'nav.files', tab: true },
  { to: '/photos', icon: 'image', label: 'nav.photos', tab: true, tabOnly: true },
  { to: '/shared', icon: 'share', label: 'nav.shared', tab: true },
  { to: '/trash', icon: 'trash', label: 'nav.trash', tab: true },
  { to: '/storage', icon: 'drive', label: 'nav.storage', tab: false },
  { to: '/settings', icon: 'sliders', label: 'nav.settings', tab: true },
]

const ADMIN_ITEM: NavItem = { to: '/admin', icon: 'shield', label: 'nav.admin', tab: false }

function NavItems({ className, mode, tabs = false }: { className: string; mode: Mode; tabs?: boolean }) {
  const { t } = useI18n()
  const { access } = useAdmin()
  let items: NavItem[]
  if (mode === 'photos') {
    items = [{ to: '/photos', icon: 'image', label: 'nav.photos', tab: true }, { to: lastPath('drive'), icon: 'drive', label: 'mode.drive', tab: true, tabOnly: true }]
  } else items = access.state === 'locked' || access.state === 'unlocked' ? [...DRIVE_NAV, ADMIN_ITEM] : DRIVE_NAV
  return items
    .filter((item) => (tabs ? item.tab : !item.tabOnly))
    .map((item) => (
      <NavLink key={item.label} to={item.to === '/photos' ? lastPath('photos') : item.to} className={className}>
        <Icon name={item.icon} size={22} />
        <span>{t(item.label)}</span>
      </NavLink>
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

/** Sidebar (desktop), icon rail (tablet) or tab bar (phone) around the routed content. */
export function AppShell() {
  const { t } = useI18n()
  const online = useOnline()
  const stream = useStreamStatus()
  const { pathname } = useLocation()
  const mode = modeOf(pathname)
  useEffect(() => rememberRoute(pathname), [pathname])
  return (
    <UploadProvider>
    <AdminProvider>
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
      </nav>
      <div className="main">
        {!online && (
          <div className="strip offline" role="status">
            <Icon name="wifioff" size={16} />
            {t('offline.strip')}
          </div>
        )}
        {online && stream === 'reconnecting' && (
          <div className="strip live" role="status">
            <Icon name="spinner" size={14} className="spin" />
            {t('sse.reconnecting')}
          </div>
        )}
        <div id="content" className="content" tabIndex={-1}>
          <Outlet />
        </div>
      </div>
      <nav className="tabs" aria-label={t('nav.main')}>
        <NavItems className="" mode={mode} tabs />
      </nav>
      <UploadPanel />
      <UpdateWatcher />
    </div>
    </AdminProvider>
    </UploadProvider>
  )
}
