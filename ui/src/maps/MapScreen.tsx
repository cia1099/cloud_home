import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { fetchMapPoints, fetchPlaces, type MapPoint } from '../api/photos'
import { thumbnailUrl } from '../api/files'
import { useLoad } from '../collections/useLoad'
import { Icon, type IconName } from '../components/Icon'
import { Menu, type MenuAnchor } from '../components/Menu'
import { LoadError } from '../components/StateView'
import { INTL_TAGS } from '../i18n/locale'
import { useI18n } from '../i18n/useI18n'
import type { MapApi } from '../photos/Wall'
import { useBreakpoint } from '../photos/useBreakpoint'
import { useOnline } from '../shell/useOnline'
import { useTheme } from '../theme/useTheme'
import { PROVIDER_LABEL } from './choice'
import { pinSize, type Pin, type Placed } from './cluster'
import './maps.css'
import { MapController, type MapSnapshot } from './controller'
import type { MapProvider } from './provider'
import { useMaps } from './useMaps'

const CELL_PX = { phone: 60, other: 80 }
const PANEL_PAGE = 90
const EMPTY: MapSnapshot = { status: 'loading', view: { lat: 0, lng: 0, zoom: 2 }, size: { w: 0, h: 0 }, pins: [] }
const noSubscribe = () => () => undefined

function MapCard({ icon, tone, title, children }: { icon: IconName; tone?: 'warn'; title: string; children: ReactNode }) {
  return (
    <div className="mp-card">
      <div className="mp-cc">
        <span className={tone ? `mp-tile ${tone}` : 'mp-tile'} aria-hidden="true">
          <Icon name={icon} size={30} />
        </span>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  )
}

/** The photos behind one pin: a grid of thumbnails, newest first, shown a page at a time. */
function PhotosPanel({ photos, sheet, onClose, onOpen }: { photos: readonly Placed[]; sheet: boolean; onClose: () => void; onOpen: (id: string) => void }) {
  const { t, tn, locale } = useI18n()
  const [shown, setShown] = useState(PANEL_PAGE)
  const title = new Intl.DateTimeFormat(INTL_TAGS[locale], { dateStyle: 'long', timeZone: 'UTC' }).format(Date.parse(photos[0].taken_at))
  return (
    <aside className={sheet ? 'mp-panel sheet' : 'mp-panel desk'} aria-label={title}>
      {sheet && <div className="mp-grab" aria-hidden="true" />}
      <div className="mp-phd">
        <h2 className="grow trunc">{title}</h2>
        <span className="small">{tn('photos.count', photos.length)}</span>
        <button type="button" className="mp-x" aria-label={t('preview.close')} onClick={onClose}>
          <Icon name="x" size={16} />
        </button>
      </div>
      <div className="mp-grid">
        {photos.slice(0, shown).map((photo) => (
          <button key={photo.id} type="button" className="mp-pt" aria-label={new Intl.DateTimeFormat(INTL_TAGS[locale], { dateStyle: 'full', timeStyle: 'short', timeZone: 'UTC' }).format(Date.parse(photo.taken_at))} onClick={() => onOpen(photo.id)}>
            <img src={thumbnailUrl(photo.id, 256)} alt="" loading="lazy" draggable={false} />
          </button>
        ))}
        {shown < photos.length && (
          <button type="button" className="btn mp-more" onClick={() => setShown(shown + PANEL_PAGE)}>
            {t('files.search.more')}
          </button>
        )}
      </div>
    </aside>
  )
}

interface CanvasProps {
  provider: MapProvider
  points: readonly MapPoint[]
  api: MapApi
  focusId: string | null
  noLocation: number
  onBrowsePlace: () => void
}

/** The map with its pins, controls and the panel of a pin. The provider is only drawn into `host`; everything else is ours. */
function MapCanvas({ provider, points, api, focusId, noLocation, onBrowsePlace }: CanvasProps) {
  const { t, tn, locale } = useI18n()
  const { resolved } = useTheme()
  const online = useOnline()
  const phone = useBreakpoint() === 'phone'
  const box = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const [controller, setController] = useState<MapController | null>(null)
  const [panel, setPanel] = useState<readonly Placed[] | null>(null)
  const [menu, setMenu] = useState<{ anchor: MenuAnchor; pin: Pin } | null>(null)
  const look = useRef({ theme: resolved, lang: locale })
  useEffect(() => {
    look.current = { theme: resolved, lang: locale }
  })
  const cell = phone ? CELL_PX.phone : CELL_PX.other

  useEffect(() => {
    const element = box.current
    const canvas = host.current
    if (!element || !canvas) return
    const next = new MapController(provider, points, cell)
    const measure = () => next.setSize({ w: element.clientWidth, h: element.clientHeight })
    measure()
    if (focusId) {
      const pin = next.focus(focusId)
      if (pin) setPanel(pin.photos)
    }
    setController(next)
    void next.attach(canvas, look.current)
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => {
      observer.disconnect()
      next.destroy()
    }
  }, [provider, points, cell, focusId])

  useEffect(() => controller?.setLook({ theme: resolved, lang: locale }), [controller, resolved, locale])

  const snapshot = useSyncExternalStore(controller?.subscribe ?? noSubscribe, () => controller?.getSnapshot() ?? EMPTY)
  const { status, pins } = snapshot

  const dateOf = useMemo(() => new Intl.DateTimeFormat(INTL_TAGS[locale], { dateStyle: 'medium', timeZone: 'UTC' }), [locale])
  const openPin = (pin: Pin) => {
    if (controller?.zoomToPin(pin)) setPanel(null)
    else setPanel(pin.photos)
  }
  const openPhoto = (id: string) => {
    if (panel) api.open(id, panel.map((p) => ({ id: p.id, day: p.taken_at.slice(0, 10) })))
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && panel) {
      setPanel(null)
      event.stopPropagation()
    } else if (event.key === '+' || event.key === '=') controller?.zoomBy(1)
    else if (event.key === '-') controller?.zoomBy(-1)
    else if (event.key === 'Home') controller?.fitAll()
  }

  const down = status === 'failed' && online
  return (
    <div className="mp-view" onKeyDown={onKeyDown}>
      {!online && (
        <div className="mp-stat" role="status">
          <Icon name="wifioff" size={16} />
          {t('map.offline')}
        </div>
      )}
      <div ref={box} className="mp-wrap" role="region" aria-label={t('map.region')} onClick={(event) => event.target === event.currentTarget && setPanel(null)}>
        <div ref={host} className="mp-host" />
        {status !== 'ready' && <div className="mp-skel" />}
        {!down && (
          <div className="mp-pins" role="group" aria-label={t('map.region')}>
            {pins.map((pin) => {
              const count = pin.photos.length
              const size = pinSize(count)
              const label = tn('map.pin', count, { place: dateOf.format(Date.parse(pin.photos[0].taken_at)) })
              return (
                <button
                  key={pin.key}
                  type="button"
                  className="mp-pin"
                  style={{ left: pin.x, top: pin.y, '--ps': `${size}px` } as CSSProperties}
                  aria-label={label}
                  aria-pressed={panel?.[0].id === pin.key}
                  onClick={() => openPin(pin)}
                  onContextMenu={(event) => {
                    event.preventDefault()
                    setMenu({ anchor: { x: event.clientX, y: event.clientY }, pin })
                  }}
                >
                  <span className={count > 1 ? 'mp-th stack' : 'mp-th'} style={{ backgroundImage: `url(${thumbnailUrl(pin.photos[0].id, 256)})` }} />
                  {count > 1 && <span className="mp-bdg">{count}</span>}
                  <span className="mp-lbl">{label}</span>
                </button>
              )
            })}
          </div>
        )}
        <div className="sr-only" role="status">
          {tn('map.in_view', pins.length)}
        </div>
        {status === 'loading' && (
          <div className="mp-chip loading" role="status">
            <Icon name="spinner" size={16} className="spin" />
            {t('map.loading')}
          </div>
        )}
        {!panel && noLocation > 0 && (
          <button type="button" className="mp-chip noloc" onClick={onBrowsePlace}>
            <Icon name="pin" size={16} />
            {tn('map.noloc', noLocation)}
          </button>
        )}
        <div className={panel && !phone ? 'mp-ctl shift' : 'mp-ctl'}>
          <div className="mp-zgrp">
            <button type="button" className="mp-cbtn" aria-label={t('map.zoom_in')} title={t('map.zoom_in')} onClick={() => controller?.zoomBy(1)}>
              <Icon name="plus" size={18} />
            </button>
            <button type="button" className="mp-cbtn" aria-label={t('map.zoom_out')} title={t('map.zoom_out')} onClick={() => controller?.zoomBy(-1)}>
              <Icon name="minus" size={18} />
            </button>
          </div>
          <button type="button" className="mp-cbtn" aria-label={t('map.fit')} title={t('map.fit')} onClick={() => controller?.fitAll()}>
            <Icon name="map" size={18} />
          </button>
        </div>
        {panel && <PhotosPanel photos={panel} sheet={phone} onClose={() => setPanel(null)} onOpen={openPhoto} />}
        {down && (
          <MapCard icon="alert" tone="warn" title={t('map.err_title')}>
            <p>{t('map.err_text')}</p>
            <div className="mp-btns">
              <button type="button" className="btn" onClick={onBrowsePlace}>
                {t('map.err_place')}
              </button>
              <button type="button" className="btn pri" onClick={() => controller && void controller.attach(host.current as HTMLElement, look.current)}>
                {t('retry')}
              </button>
            </div>
          </MapCard>
        )}
      </div>
      {menu && (
        <Menu
          anchor={menu.anchor}
          label={t('map.region')}
          onClose={() => setMenu(null)}
          items={[
            { label: t('map.zoom_in'), icon: 'plus', onSelect: () => controller?.zoomToPin(menu.pin), disabled: !controller?.zoomTarget(menu.pin) },
            { label: tn('map.show_n', menu.pin.photos.length), icon: 'image', onSelect: () => setPanel(menu.pin.photos) },
          ]}
        />
      )}
    </div>
  )
}

/** The Map view of Photos: first-time card, loading and error states, empty library, and the map (design/photos-map-spec.md sections 3 to 6). */
export function MapScreen({ api, focusId, onLeave, onBrowsePlace }: { api: MapApi; focusId: string | null; onLeave: () => void; onBrowsePlace: () => void }) {
  const { t } = useI18n()
  const maps = useMaps()
  const { state, reload } = useLoad((signal) => fetchMapPoints({}, signal))
  const places = useLoad((signal) => fetchPlaces({}, signal), true)
  const noLocation = places.state.status === 'ready' ? (places.state.data.no_location?.count ?? 0) : 0

  if (!maps.provider) return null
  if (!maps.enabled) {
    return (
      <div className="mp-view">
        <div className="mp-wrap">
          <div className="mp-skel still" />
          <MapCard icon="map" title={t('map.intro_title')}>
            <p className="mp-pv">{t('map.privacy', { provider: t(PROVIDER_LABEL[maps.provider.id]) })}</p>
            <p className="mp-alt">{t('map.intro_alt')}</p>
            <div className="mp-btns">
              <button type="button" className="btn" onClick={onLeave}>
                {t('map.not_now')}
              </button>
              <button type="button" className="btn pri" onClick={() => maps.setEnabled(true)}>
                {t('map.turn_on')}
              </button>
            </div>
          </MapCard>
        </div>
      </div>
    )
  }
  if (state.status === 'loading') return <div className="mp-view"><div className="mp-wrap"><div className="mp-skel" role="status" aria-label={t('map.loading')} /></div></div>
  if (state.status === 'error') return <LoadError error={state.error} onRetry={reload} />
  if (state.data.length === 0) {
    return (
      <div className="mp-view">
        <div className="mp-wrap">
          <div className="mp-skel still" />
          <MapCard icon="pin" title={t('map.empty_title')}>
            <p>{t('map.empty_text')}</p>
          </MapCard>
        </div>
      </div>
    )
  }
  return <MapCanvas provider={maps.provider} points={state.data} api={api} focusId={focusId} noLocation={noLocation} onBrowsePlace={onBrowsePlace} />
}
