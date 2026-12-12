import type { KeyboardEvent, ReactNode } from 'react'
import { Link } from 'react-router'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import { FolderIcon } from './FolderIcon'
import { folderColorOf } from './folderColor'
import { DropTip } from './DropTip'
import { useDropTarget } from './useDropTarget'
import type { Crumb } from './model'
import type { View } from './prefs'

const folderPath = (id: string | null) => (id ? `/files/${encodeURIComponent(id)}` : '/files')

/** An ancestor in the path: a link, and a place dragged items can be dropped. */
function CrumbLink({ id, name, onNavigate }: { id: string | null; name: string; onNavigate: () => void }) {
  const drop = useDropTarget({ id, name })
  return (
    <span className="crumb-part">
      <Link to={folderPath(id)} draggable={false} className={drop.over === 'ok' ? 'drop-ok' : undefined} onClick={onNavigate} {...drop.props}>
        {name}
      </Link>
      <DropTip over={drop.over} name={name} at={drop.at} />
      <Icon name="chevR" size={14} />
    </span>
  )
}

/** Every ancestor is a link. On a phone only a back chevron and the current folder remain (CSS). */
export function Breadcrumbs({ trail, onNavigate }: { trail: Crumb[]; onNavigate: () => void }) {
  const { t } = useI18n()
  const all: { id: string | null; name: string; color?: string | null }[] = [{ id: null, name: t('nav.files') }, ...trail]
  const current = all[all.length - 1]
  const parent = all[all.length - 2]
  return (
    <nav className="crumbs" aria-label={t('files.breadcrumb')}>
      {parent && (
        <Link className="crumb-back ibtn" to={folderPath(parent.id)} aria-label={t('files.back')} onClick={onNavigate}>
          <Icon name="chevL" size={20} />
        </Link>
      )}
      {all.slice(0, -1).map((crumb) => (
        <CrumbLink key={crumb.id ?? 'root'} id={crumb.id} name={crumb.name} onNavigate={onNavigate} />
      ))}
      <span className="cur" aria-current="page">
        {current.id && <FolderIcon color={folderColorOf(current.color)} size={22} />}
        <span className="cur-name">{current.name}</span>
      </span>
    </nav>
  )
}

export function SearchField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useI18n()
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && value) {
      event.preventDefault()
      onChange('')
    }
  }
  return (
    <div className="search" role="search">
      <Icon name="search" size={16} />
      <input
        type="search"
        value={value}
        placeholder={t('files.search.placeholder')}
        aria-label={t('files.search.placeholder')}
        maxLength={100}
        autoComplete="off"
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
      />
      {value && (
        <button type="button" className="x" aria-label={t('files.search.clear')} onClick={() => onChange('')}>
          <Icon name="x" size={12} />
        </button>
      )}
    </div>
  )
}

export function ViewToggle({ view, onChange }: { view: View; onChange: (view: View) => void }) {
  const { t } = useI18n()
  return (
    <div className="seg" role="group" aria-label={t('files.view_as')}>
      {(['grid', 'list'] as const).map((mode) => (
        <button key={mode} type="button" aria-pressed={view === mode} aria-label={t(mode === 'grid' ? 'files.view.grid' : 'files.view.list')} onClick={() => onChange(mode)}>
          <Icon name={mode} size={18} />
        </button>
      ))}
    </div>
  )
}

/** Replaces the toolbar while something is selected (accent tint); the page supplies the actions of what is selected. */
export function SelectionBar({
  count,
  group,
  quiet,
  onClear,
  children,
}: {
  count: number
  /** The folder, when Select All took everything in it: "24 selected · Documents". */
  group?: string
  /** Not a live region while a marquee drag runs: the count is announced once at its end. */
  quiet: boolean
  onClear: () => void
  children: ReactNode
}) {
  const { t, tn } = useI18n()
  return (
    <div className="selbar">
      <span className="count" role={quiet ? undefined : 'status'}>
        {group ? t('sel.in_group', { count: tn('files.selected', count), group }) : tn('files.selected', count)}
      </span>
      <div className="acts">{children}</div>
      <span className="grow" />
      <button type="button" className="abtn" onClick={onClear}>
        {t('files.deselect')}
      </button>
    </div>
  )
}
