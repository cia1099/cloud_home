import { Icon } from '../components/Icon'
import { SlideHint } from '../files/SlideHint'
import { useI18n } from '../i18n/useI18n'

export interface AreaBarProps {
  /** Photos in the area (or all photos while the map is down); null while the area is not known yet. */
  count: number | null
  /** The map is down: the grid shows every photo with a location and the header counts plainly. */
  all: boolean
  phone: boolean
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
  /** Opens the More menu at this screen position. */
  onMore: (at: { x: number; y: number }) => void
}

/** The header of the grid pane: the count and Select All in This Area, or, while photos are selected, the selection bar (design/photos-map-spec.md section 13.5). */
export function AreaBar(p: AreaBarProps) {
  const { t, tn } = useI18n()
  const selecting = p.manual || p.selected > 0
  if (!selecting) {
    return (
      <div className="sp-hd">
        <button type="button" className="sp-count" aria-live="polite" onClick={p.onCountClick} tabIndex={p.phone ? 0 : -1}>
          {p.count === null ? t('split.loading') : p.all ? tn('photos.count', p.count) : tn('split.in_area', p.count)}
        </button>
        {p.count !== null && p.count > 0 && !p.allSelected && (
          <button type="button" className="sp-link" onClick={p.onSelectArea}>
            {p.phone ? t('split.select_all') : t('split.select_area')}
          </button>
        )}
        {p.phone && p.count !== null && p.count > 0 && (
          <button type="button" className="sp-link" onClick={p.onManual}>
            {t('photos.select')}
          </button>
        )}
      </div>
    )
  }
  const none = p.selected === 0 || !p.online
  const showAll = !p.allSelected && p.count !== null && p.count > 0
  return (
    <div className="sp-sel">
      <SlideHint selecting />
      <div className="sp-hd" role="toolbar" aria-label={tn('photos.selected', p.selected)}>
        {p.phone ? (
          <button type="button" className="sp-link" onClick={p.onClear}>
            {t('photos.deselect')}
          </button>
        ) : (
          <button type="button" className="sp-ibtn" aria-label={t('photos.deselect')} title={t('photos.deselect')} onClick={p.onClear}>
            <Icon name="x" size={18} />
          </button>
        )}
        <span className="sp-count" role={p.quiet ? undefined : 'status'}>
          {p.allSelected ? t('sel.in_group', { count: tn('photos.selected', p.selected), group: t('split.this_area') }) : tn('photos.selected', p.selected)}
        </span>
        <span className="sp-grow" />
        {!p.phone && <Actions {...p} none={none} />}
      </div>
      {p.phone && (
        <div className="sp-acts" role="toolbar" aria-label={tn('photos.selected', p.selected)}>
          <Actions {...p} none={none} />
        </div>
      )}
      {(p.outside > 0 || showAll) && (
        <div className="sp-note">
          {p.outside > 0 && (
            <button type="button" className="sp-link" onClick={p.onShowOutside}>
              {tn('split.outside', p.outside)}
            </button>
          )}
          {showAll && (
            <button type="button" className="sp-link" onClick={p.onSelectArea}>
              {t('split.select_area')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function Actions({ none, canShare, onAlbum, onDownload, onShare, onTrash, onMore }: AreaBarProps & { none: boolean }) {
  const { t } = useI18n()
  const button = (label: string, icon: Parameters<typeof Icon>[0]['name'], run: () => void, disabled: boolean, cls = 'sp-ibtn') => (
    <button type="button" className={cls} disabled={disabled} aria-label={label} title={label} onClick={run}>
      <Icon name={icon} size={18} />
    </button>
  )
  return (
    <>
      {button(t('al.add_to'), 'albums', onAlbum, none)}
      {button(t('download.action'), 'download', onDownload, none)}
      {button(t('share.action'), 'share', onShare, none || !canShare)}
      {button(t('photos.trash'), 'trash', onTrash, none, 'sp-ibtn dng')}
      <button
        type="button"
        className="sp-ibtn"
        aria-label={t('photos.more')}
        title={t('photos.more')}
        aria-haspopup="menu"
        onClick={(event) => {
          const at = event.currentTarget.getBoundingClientRect()
          onMore({ x: Math.max(8, at.right - 220), y: at.bottom + 6 })
        }}
      >
        <Icon name="more" size={18} />
      </button>
    </>
  )
}
