import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { thumbnailUrl } from '../api/files'
import { Icon } from '../components/Icon'
import { INTL_TAGS } from '../i18n/locale'
import { useI18n } from '../i18n/useI18n'
import type { Placed } from './cluster'
import { Directions } from './DirectionsLink'
import { dateRange, formatCoords, placeParts } from './format'
import { useAddress, useOfflinePlace, type PlaceSource } from './names'
import type { PlaceSubject } from './place'
import './placecard.css'
import type { MapProvider } from './provider'

const STRIP_MAX = 12
const GRID_PAGE = 90

export interface PlaceCardProps {
  subject: PlaceSubject
  /** A point on the map (photos "nearby") rather than a pin or a photo's own place (photos "here"). */
  nearby: boolean
  /** The photos of the card, newest first; null while they are still on their way. */
  photos: readonly Placed[] | null
  /** A photo whose offline `City, CC` names the card (the pin's newest, or the nearest photo to a point). */
  source: PlaceSource | null
  /** The chosen provider: its route planner for Directions. Null when none is set up. */
  provider: MapProvider | null
  /** The provider to ask for the address: null when maps are switched off (nothing is requested then). */
  lookup: MapProvider | null
  online: boolean
  sheet: boolean
  /** The lightbox's card is dark in both themes. */
  dark?: boolean
  expanded: boolean
  /** Opened from the keyboard: focus goes to the title and the name is announced. */
  keyboard: boolean
  onExpand: () => void
  onBack: () => void
  onClose: () => void
  onOpenPhoto: (id: string) => void
  /** Pins with children only: shows the Zoom In button. */
  onZoomIn?: () => void
}

/** The photos of the card as a grid, a page at a time (the expanded card, "See All"). */
function Grid({ photos, onOpen }: { photos: readonly Placed[]; onOpen: (id: string) => void }) {
  const { t, locale } = useI18n()
  const [shown, setShown] = useState(GRID_PAGE)
  const label = new Intl.DateTimeFormat(INTL_TAGS[locale], { dateStyle: 'full', timeStyle: 'short', timeZone: 'UTC' })
  return (
    <div className="mp-grid">
      {photos.slice(0, shown).map((photo) => (
        <button key={photo.id} type="button" className="mp-pt" aria-label={label.format(Date.parse(photo.taken_at))} onClick={() => onOpen(photo.id)}>
          <img src={thumbnailUrl(photo.id, 256)} alt="" loading="lazy" draggable={false} />
        </button>
      ))}
      {shown < photos.length && (
        <button type="button" className="btn mp-more" onClick={() => setShown(shown + GRID_PAGE)}>
          {t('files.search.more')}
        </button>
      )}
    </div>
  )
}

/** The strip of the first photos: one tab stop, arrow keys move along it. */
function Strip({ photos, label, onOpen, onExpand }: { photos: readonly Placed[]; label: string; onOpen: (id: string) => void; onExpand: () => void }) {
  const { t } = useI18n()
  const row = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(0)
  const shown = photos.slice(0, STRIP_MAX)
  const more = photos.length - shown.length
  const stops = shown.length + (more > 0 ? 1 : 0)
  const move = (event: KeyboardEvent) => {
    const next = event.key === 'ArrowRight' ? active + 1 : event.key === 'ArrowLeft' ? active - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? stops - 1 : null
    if (next === null) return
    event.preventDefault()
    const to = Math.max(0, Math.min(stops - 1, next))
    setActive(to)
    row.current?.querySelectorAll<HTMLElement>('button')[to]?.focus()
  }
  return (
    <div ref={row} className="pc-strip" role="list" aria-label={label} onKeyDown={move}>
      {shown.map((photo, i) => (
        <button key={photo.id} type="button" role="listitem" className="pc-sp" tabIndex={i === active ? 0 : -1} aria-label={t('card.photo_of', { i: i + 1, n: photos.length })} onClick={() => onOpen(photo.id)}>
          <img src={thumbnailUrl(photo.id, 256)} alt="" loading="lazy" draggable={false} />
        </button>
      ))}
      {more > 0 && (
        <button type="button" role="listitem" className="pc-sp more" tabIndex={active === shown.length ? 0 : -1} aria-label={t('card.see_all')} onClick={onExpand}>
          +{more}
        </button>
      )}
    </div>
  )
}

/**
 * What is here, what did I take here, and how do I get there again (design/photos-map-spec.md section 12): the
 * same card for a pin, a cluster, an empty point of the map and the lightbox's place block. The offline name is on
 * screen at once; the provider's address arrives later and only replaces the address line.
 */
export function PlaceCard({ subject, nearby, photos, source, provider, lookup, online, sheet, dark, expanded, keyboard, onExpand, onBack, onClose, onOpenPhoto, onZoomIn }: PlaceCardProps) {
  const { t, tn, locale } = useI18n()
  const tag = INTL_TAGS[locale]
  const title = useRef<HTMLHeadingElement>(null)
  const { address, retry } = useAddress(lookup, subject.wgs, locale, online)
  const offline = useOfflinePlace(source)
  const city = offline ? placeParts(offline.place, offline.place_name, tag) : null

  const back = useRef<HTMLButtonElement>(null)
  const mounted = useRef(false)
  // Focus follows the card: the title when it opened from the keyboard, Back in the grid, the title again after Back.
  useEffect(() => {
    if (expanded) back.current?.focus()
    else if (keyboard || mounted.current) title.current?.focus()
    mounted.current = true
  }, [keyboard, expanded])
  // The card moves to another place (a click on the map or a pin) without closing: from the keyboard the title takes focus again.
  useEffect(() => {
    if (keyboard) title.current?.focus()
  }, [keyboard, subject])

  const base = nearby ? null : (city?.city ?? null)
  const fallbackLine = nearby ? (city?.city ? t('card.near', { place: city.city }) : null) : city ? [city.city, city.country].filter(Boolean).join(', ') : null
  const name = (address.status === 'ok' && address.found.title) || base || t('card.spot')
  const line = address.status === 'ok' ? address.found.address : address.status === 'loading' ? null : fallbackLine
  const count = photos?.length ?? 0
  const range = photos ? dateRange(photos.map((p) => p.taken_at), tag) : null
  const countLabel = tn(nearby ? 'card.nearby' : 'card.here', count)
  const placeKey = `${subject.road.lat},${subject.road.lng}`
  const cls = ['pc', sheet ? 'sheet' : 'desk', dark ? 'lbcard' : '', expanded ? 'expanded' : ''].filter(Boolean).join(' ')

  return (
    <section
      className={cls}
      role="dialog"
      aria-label={t('card.label')}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && expanded) {
          onBack()
          event.stopPropagation()
        }
      }}
    >
      {keyboard && (
        <p className="sr-only" role="status">
          {t('card.opened', { place: name })}
        </p>
      )}
      <div className="pc-hd">
        {expanded && (
          <button ref={back} type="button" className="pc-x" aria-label={t('files.back')} onClick={onBack}>
            <Icon name="chevL" size={16} />
          </button>
        )}
        <div className="pc-ttl">
          {sheet && !expanded && <div className="mp-grab" aria-hidden="true" />}
          <h2 ref={title} tabIndex={-1}>
            <span key={name} className="pc-fade">
              {name}
            </span>
          </h2>
          {!expanded && (
            <>
              {address.status === 'loading' && (
                <p className="pc-addr" aria-busy="true">
                  <span className="pc-skel" role="status" aria-label={t('card.looking_up')} />
                </p>
              )}
              {line && <p className="pc-addr">{line}</p>}
              {address.status === 'failed' && (
                <p className="pc-addr pc-fail" role="status">
                  {t('card.lookup_failed')}
                  <button type="button" onClick={retry}>
                    {t('retry')}
                  </button>
                </p>
              )}
              {address.status === 'offline' && (
                <p className="pc-addr pc-fail" role="status">
                  <Icon name="wifioff" size={14} />
                  {t('card.lookup_offline')}
                </p>
              )}
            </>
          )}
        </div>
        {expanded && <span className="small">{countLabel}</span>}
        <button type="button" className="pc-x" aria-label={t('preview.close')} onClick={onClose}>
          <Icon name="x" size={16} />
        </button>
      </div>

      {expanded && photos ? (
        <Grid key={placeKey} photos={photos} onOpen={onOpenPhoto} />
      ) : (
        <div className="pc-body">
          <div className="pc-meta">
            <div>
              <Icon name="pin" size={14} />
              <span className="num">
                <span className="sr-only">{t('lb.coords')}: </span>
                {formatCoords(subject.wgs.lat, subject.wgs.lng, tag)}
              </span>
            </div>
            {range && (
              <div>
                <Icon name="calendar" size={14} />
                <span>{range}</span>
              </div>
            )}
          </div>
          <Directions
            provider={provider}
            wgs={subject.wgs}
            name={name}
            extra={
              onZoomIn && (
                <button type="button" className="pc-zin" aria-label={t('map.zoom_in')} title={t('map.zoom_in')} onClick={onZoomIn}>
                  <Icon name="plus" size={18} />
                </button>
              )
            }
          />
          {photos === null ? (
            <div className="pc-strip" aria-busy="true">
              {Array.from({ length: 4 }, (_, i) => (
                <span key={i} className="pc-sp sk" />
              ))}
            </div>
          ) : count === 0 ? (
            <div className="pc-none">
              <b>{t('card.empty_title')}</b>
              {t('card.empty_text')}
            </div>
          ) : (
            <>
              <div className="pc-sh">
                <span>{countLabel}</span>
                {count > STRIP_MAX && (
                  <button type="button" onClick={onExpand}>
                    {t('card.see_all')}
                  </button>
                )}
              </div>
              <Strip key={placeKey} photos={photos} label={countLabel} onOpen={onOpenPhoto} onExpand={onExpand} />
            </>
          )}
        </div>
      )}
    </section>
  )
}
