import { Fragment, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import type { Anchor } from '../components/floating'
import { Icon, type IconName } from '../components/Icon'
import { Menu } from '../components/Menu'
import { useI18n } from '../i18n/useI18n'
import { FolderIcon } from './FolderIcon'
import { folderColorOf } from './folderColor'
import { DropTip } from './DropTip'
import { useDropTarget } from './useDropTarget'
import type { Crumb } from './model'
import type { View } from './prefs'

/** A parent folder narrower than this, with its name cut off, no longer tells which folder it is. */
const READABLE_CRUMB = 80

const folderPath = (id: string | null) => (id ? `/files/${encodeURIComponent(id)}` : '/files')

/** An ancestor in the path: a link, and a place dragged items can be dropped. */
function CrumbLink({ id, name, onNavigate }: { id: string | null; name: string; onNavigate: () => void }) {
  const drop = useDropTarget({ id, name })
  return (
    <span className={id === null ? 'crumb-part top' : 'crumb-part'}>
      <Link to={folderPath(id)} draggable={false} className={drop.over === 'ok' ? 'drop-ok' : undefined} onClick={onNavigate} {...drop.props}>
        {name}
      </Link>
      <DropTip over={drop.over} name={name} at={drop.at} />
      <Icon name="chevR" size={14} />
    </span>
  )
}

/**
 * From 1280 px the path in full; an ancestor that would be cut to less than 80 px folds into a "..." menu, the middle
 * ones first, then the parent. Below that a back chevron and the current folder, and from 1100 px the "..." menu of all
 * folders above between them (R-125). CSS picks by the width of the window; this component only measures what fits.
 */
export function Breadcrumbs({ trail, onNavigate }: { trail: Crumb[]; onNavigate: () => void }) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const nav = useRef<HTMLElement>(null)
  const [width, setWidth] = useState(0)
  const all: { id: string | null; name: string; color?: string | null }[] = [{ id: null, name: t('nav.files') }, ...trail]
  const current = all[all.length - 1]
  const above = all.slice(0, -1)
  const parent = above.at(-1)
  // "It does not fit" holds for one width and one path; either changing measures again, from the full path.
  const measured = `${width}|${all.map((crumb) => crumb.name).join('/')}`
  const [fold, setFold] = useState({ of: '', level: 0 })
  const level = fold.of === measured ? fold.level : 0
  // Level 1 folds the folders between the top and the parent, level 2 the parent too; the top always stays.
  const folded = level === 0 ? [] : above.slice(1, level === 1 ? -1 : above.length)
  const [menu, setMenu] = useState<{ at: Anchor; crumbs: typeof above } | null>(null)

  useLayoutEffect(() => {
    const element = nav.current
    if (!element) return
    const read = () => setWidth(element.clientWidth)
    read()
    const observer = new ResizeObserver(read)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    const element = nav.current
    if (!element || level === 2) return
    const unreadable = [...element.querySelectorAll('.crumb-part a')].some((link) => link.clientWidth < Math.min(link.scrollWidth, READABLE_CRUMB))
    if (unreadable || element.scrollWidth > element.clientWidth) setFold({ of: measured, level: level + 1 })
  }, [measured, level])

  const foldButton = (crumbs: typeof above, className: string) => (
    <span className={className}>
      <button type="button" className="ibtn" aria-label={t('files.breadcrumb_more')} aria-haspopup="menu" onClick={(event) => setMenu({ at: event.currentTarget, crumbs })}>
        <Icon name="more" size={18} />
      </button>
      <Icon name="chevR" size={14} />
    </span>
  )

  return (
    <nav ref={nav} className="crumbs" aria-label={t('files.breadcrumb')}>
      {parent && (
        <Link className="crumb-back ibtn" to={folderPath(parent.id)} aria-label={t('files.back')} onClick={onNavigate}>
          <Icon name="chevL" size={20} />
        </Link>
      )}
      {above.length > 1 && foldButton(above, 'crumb-fold all')}
      {above.map((crumb, i) => (
        <Fragment key={crumb.id ?? 'root'}>
          {i === 1 && folded.length > 0 && foldButton(folded, 'crumb-fold')}
          {!folded.includes(crumb) && <CrumbLink id={crumb.id} name={crumb.name} onNavigate={onNavigate} />}
        </Fragment>
      ))}
      <span className="cur" aria-current="page">
        {current.id && <FolderIcon color={folderColorOf(current.color)} size={22} />}
        <span className="cur-name">{current.name}</span>
      </span>
      {menu && (
        <Menu
          anchor={menu.at}
          label={t('files.breadcrumb_more')}
          onClose={() => setMenu(null)}
          items={menu.crumbs.map((crumb) => ({
            label: crumb.name,
            icon: 'folder' as const,
            onSelect: () => {
              onNavigate()
              void navigate(folderPath(crumb.id))
            },
          }))}
        />
      )}
    </nav>
  )
}

export function SearchField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useI18n()
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    // First the words, then the field: an empty one closes with its focus.
    if (value) onChange('')
    else event.currentTarget.blur()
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

/** One action of the selection bar. Where the bar has no room for words (tablet, three actions or more) the icon stands alone, with a tooltip. */
export function SelectionAction({ icon, label, danger = false, onClick }: { icon: IconName; label: string; danger?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={danger ? 'abtn dng' : 'abtn'} title={label} onClick={onClick}>
      <Icon name={icon} size={18} />
      <span className="alabel">{label}</span>
    </button>
  )
}
