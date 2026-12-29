import type { Anchor } from '../components/floating'
import { Icon, type IconName } from '../components/Icon'
import { SlideHint } from '../files/SlideHint'
import { useI18n } from '../i18n/useI18n'

export interface AreaBarProps {
  /** Photos in the area (or all photos while the map is down); null while the area is not known yet. */
  count: number | null
  /** The map is down: the grid shows every photo with a location and the header counts plainly. */
  all: boolean
  /** The sheet's layout: the header keeps its one row, so the sheet and its photos do not move while selecting. */
  narrow: boolean
  /** A phone: the actions float above the tab bar instead of standing in the header (`AreaActions`). */
  floating: boolean
  selected: number
  /** A box or a slide is running: the live count stays quiet until it ends. */
  quiet: boolean
  /** Selected photos outside the area. */
  outside: number
  /** Zooms and moves the map to fit every selected photo. */
  onShowOutside: () => void
  /** Every photo of the area is selected: Select All in This Area goes away. */
  allSelected: boolean
  /** The person pressed Select (touch): ticks show before anything is selected. */
  manual: boolean
  online: boolean
  /** Share needs exactly one photo. */
  canShare: boolean
  onSelectArea: () => void
  onManual: () => void
  onClear: () => void
  onCountClick: () => void
  onAlbum: () => void
  onDownload: () => void
  onShare: () => void
  onTrash: () => void
  /** Opens the More menu next to this button. */
  onMore: (at: Anchor) => void
}

/** The header of the grid pane: the count and Select All in This Area, or, while photos are selected, the selection bar (design/photos-map-spec.md section 13.5). */
export function AreaBar(p: AreaBarProps) {
  const { t, tn } = useI18n()
  const selecting = p.manual || p.selected > 0
  if (!selecting) {
    return (
      <div className="sp-hd">
        <button type="button" className="sp-count" aria-live="polite" onClick={p.onCountClick} tabIndex={p.narrow ? 0 : -1}>
          {p.count === null ? t('split.loading') : p.all ? tn('photos.count', p.count) : tn('split.in_area', p.count)}
        </button>
        {p.count !== null && p.count > 0 && !p.allSelected && (
          <button type="button" className="sp-link" onClick={p.onSelectArea}>
            {p.narrow ? t('split.select_all') : t('split.select_area')}
          </button>
        )}
        {p.narrow && p.count !== null && p.count > 0 && (
          <button type="button" className="sp-link" onClick={p.onManual}>
            {t('photos.select')}
          </button>
        )}
      </div>
    )
  }
  const showAll = !p.allSelected && p.count !== null && p.count > 0
  const outside = p.outside > 0 && !p.floating && (
    <button type="button" className="sp-link" onClick={p.onShowOutside}>
      {tn('split.outside', p.outside)}
    </button>
  )
  const selectAll = showAll && (
    <button type="button" className="sp-link" onClick={p.onSelectArea}>
      {p.narrow ? t('split.select_all') : t('split.select_area')}
    </button>
  )
  return (
    <div className="sp-sel">
      {!p.floating && <SlideHint selecting />}
      <div className="sp-hd" role="toolbar" aria-label={tn('photos.selected', p.selected)}>
        <button type="button" className="sp-ibtn" aria-label={t('photos.deselect')} title={t('photos.deselect')} onClick={p.onClear}>
          <Icon name="x" size={18} />
        </button>
        <span className="sp-count" role={p.quiet ? undefined : 'status'}>
          {p.allSelected ? t('sel.in_group', { count: tn('photos.selected', p.selected), group: t('split.this_area') }) : tn('photos.selected', p.selected)}
        </span>
        <span className="sp-grow" />
        {p.narrow && selectAll}
        {!p.floating && <Actions {...p} />}
      </div>
      {(outside || (!p.narrow && selectAll)) && (
        <div className="sp-note">
          {outside}
          {!p.narrow && selectAll}
        </div>
      )}
    </div>
  )
}

/** A phone's selection actions: the floating bar over the tab bar that Photos, Drive and Trash use, the hint above it. */
export function AreaActions(p: AreaBarProps) {
  const { tn } = useI18n()
  return (
    <>
      <div className="sp-over">
        <SlideHint selecting />
        {p.outside > 0 && (
          <button type="button" className="sp-link" onClick={p.onShowOutside}>
            {tn('split.outside', p.outside)}
          </button>
        )}
      </div>
      <div className="selbar sp-float">
        <div className="acts" role="toolbar" aria-label={tn('photos.selected', p.selected)}>
          <Actions {...p} />
        </div>
      </div>
    </>
  )
}

function Actions({ floating, selected, online, canShare, onAlbum, onDownload, onShare, onTrash, onMore }: AreaBarProps) {
  const { t } = useI18n()
  const none = selected === 0 || !online
  /** In the header an icon; in the floating bar the icon above its name. */
  const button = (label: string, icon: IconName, run: (at: HTMLElement) => void, disabled: boolean, danger = false, menu = false) => (
    <button
      type="button"
      className={[floating ? 'abtn' : 'sp-ibtn', danger ? 'dng' : ''].filter(Boolean).join(' ')}
      disabled={disabled}
      aria-label={floating ? undefined : label}
      title={label}
      aria-haspopup={menu ? 'menu' : undefined}
      onClick={(event) => run(event.currentTarget)}
    >
      <Icon name={icon} size={18} />
      {floating && <span className="alabel">{label}</span>}
    </button>
  )
  return (
    <>
      {button(t('al.add_to'), 'albums', onAlbum, none)}
      {button(t('download.action'), 'download', onDownload, none)}
      {button(t('share.action'), 'share', onShare, none || !canShare)}
      {button(t('photos.trash'), 'trash', onTrash, none, true)}
      {button(t('photos.more'), 'more', onMore, false, false, true)}
    </>
  )
}
