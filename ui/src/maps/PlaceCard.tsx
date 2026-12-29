import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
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
  /** Docked at the top of the split view's photo pane (design section 13.6): no strip, the grid next to it is the list. */
  docked?: boolean
  /** Docked on a phone below the full snap: one compact row, no coordinates, dates or caption. */
  compact?: boolean
  /** The lightbox's card on a phone is a sheet. */
  sheet?: boolean
  /** The lightbox's card is dark in both themes. */
  dark?: boolean
  /** Opened from the keyboard: focus goes to the title and the name is announced. */
  keyboard: boolean
  onClose: () => void
  /** The name the card shows now, for the live region that says what is highlighted. */
  onName?: (name: string) => void
  /** The lightbox's strip: moves the lightbox to this photo. */
  onOpenPhoto?: (id: string) => void
  /** The lightbox's strip end tile and header link: closes the lightbox and shows this place in the Map view. */
  onOpenInMap?: () => void
  /** Pins with children only: shows the Zoom In button. */
  onZoomIn?: () => void
}

/** The strip of the first photos: one tab stop, arrow keys move along it. */
function Strip({ photos, label, onOpen, onMore }: { photos: readonly Placed[]; label: string; onOpen: (id: string) => void; onMore?: () => void }) {
  const { t } = useI18n()
  const row = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(0)
  const shown = photos.slice(0, STRIP_MAX)
  const more = photos.length - shown.length
  const stops = shown.length + (more > 0 && onMore ? 1 : 0)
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
      {more > 0 && onMore && (
        <button type="button" role="listitem" className="pc-sp more" tabIndex={active === shown.length ? 0 : -1} aria-label={t('lb.open_map')} onClick={onMore}>
          +{more}
        </button>
      )}
    </div>
  )
}

/**
 * What is here, what did I take here, and how do I get there again (design/photos-map-spec.md section 12): the
 * same card for a pin, a cluster, an empty point of the map and the lightbox's place block. In the Map split view it
 * is docked above the photo grid and has no strip. The offline name is on screen at once; the provider's address
 * arrives later and only replaces the address line.
 */
export function PlaceCard({ subject, nearby, photos, source, provider, lookup, online, docked, compact, sheet, dark, keyboard, onClose, onName, onOpenPhoto, onOpenInMap, onZoomIn }: PlaceCardProps) {
  const { t, tn, locale } = useI18n()
  const tag = INTL_TAGS[locale]
  const title = useRef<HTMLHeadingElement>(null)
  const id = useId()
  const { address, retry } = useAddress(lookup, subject.wgs, locale, online)
  const offline = useOfflinePlace(source)
  const city = offline ? placeParts(offline.place, offline.place_name, tag) : null

  // Focus follows the card when it opened from the keyboard, and again when it moves to another place without closing.
  useEffect(() => {
    if (keyboard) title.current?.focus()
  }, [keyboard, subject])

  const base = nearby ? null : (city?.city ?? null)
  const fallbackLine = nearby ? (city?.city ? t('card.near', { place: city.city }) : null) : city ? [city.city, city.country].filter(Boolean).join(', ') : null
  const name = (address.status === 'ok' && address.found.title) || base || t('card.spot')
  useEffect(() => onName?.(name), [onName, name])
  const line = address.status === 'ok' ? address.found.address : address.status === 'loading' ? null : fallbackLine
  const count = photos?.length ?? 0
  const range = photos ? dateRange(photos.map((p) => p.taken_at), tag) : null
  const countLabel = tn(nearby ? 'card.nearby' : 'card.here', count)
  const placeKey = `${subject.road.lat},${subject.road.lng}`
  const cls = ['pc', docked ? 'docked' : sheet ? 'sheet' : 'desk', compact ? 'compact' : '', dark ? 'lbcard' : ''].filter(Boolean).join(' ')

  return (
    <section id={id} className={cls} role="dialog" aria-label={t('card.label')} aria-labelledby={compact ? `${id} ${id}t` : undefined}>
      {keyboard && (
        <p className="sr-only" role="status">
          {t('card.opened', { place: name })}
        </p>
      )}
      <div className="pc-hd">
        <div className="pc-ttl">
          {sheet && !docked && <div className="mp-grab" aria-hidden="true" />}
          <h2 ref={title} id={`${id}t`} tabIndex={-1}>
            <span key={name} className="pc-fade">
              {name}
            </span>
          </h2>
          {address.status === 'loading' && (
            <p className="pc-addr" aria-busy="true">
              <span className="pc-skel" role="status" aria-label={t('card.looking_up')} />
            </p>
          )}
          {/* compact has one line: what went wrong takes the place of the address */}
          {line && !(compact && (address.status === 'failed' || address.status === 'offline')) && <p className="pc-addr">{line}</p>}
          {address.status === 'failed' && (
            <p className="pc-addr pc-fail" role="status">
              <span className={compact ? 'sr-only' : undefined}>{t('card.lookup_failed')}</span>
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
        </div>
        <button type="button" className="pc-x" aria-label={t('preview.close')} onClick={onClose}>
          <Icon name="x" size={16} />
        </button>
      </div>

      {compact ? (
        <Directions
          provider={provider}
          wgs={subject.wgs}
          name={name}
          compact
          extra={
            onZoomIn && (
              <button type="button" className="pc-zin" aria-label={t('map.zoom_in')} title={t('map.zoom_in')} onClick={onZoomIn}>
                <Icon name="plus" size={18} />
              </button>
            )
          }
        />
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
          {docked ? (
            photos !== null &&
            count === 0 && (
              <div className="pc-none">
                <b>{t('card.empty_title')}</b>
                {t('card.empty_text')}
              </div>
            )
          ) : photos === null ? (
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
                {onOpenInMap && (
                  <button type="button" onClick={onOpenInMap}>
                    {t('lb.open_map')}
                  </button>
                )}
              </div>
              <Strip key={placeKey} photos={photos} label={countLabel} onOpen={(id) => onOpenPhoto?.(id)} onMore={onOpenInMap} />
            </>
          )}
        </div>
      )}
    </section>
  )
}
