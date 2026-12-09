import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type MouseEvent } from 'react'
import { thumbnailUrl } from '../api/files'
import type { MapPoint } from '../api/photos'
import { Icon } from '../components/Icon'
import { Menu, type MenuAnchor } from '../components/Menu'
import { INTL_TAGS } from '../i18n/locale'
import { useI18n } from '../i18n/useI18n'
import { useBreakpoint } from '../photos/useBreakpoint'
import type { MapApi } from '../photos/Wall'
import { useOnline } from '../shell/useOnline'
import { useTheme } from '../theme/useTheme'
import { pinSize, type Pin, type Placed } from './cluster'
import { MapController, type MapSnapshot } from './controller'
import { MapCard } from './MapCard'
import { fromScreen, toScreen, type LatLng } from './mercator'
import type { PlaceSource } from './names'
import { PlaceCard } from './PlaceCard'
import { clickRadiusM, NEAR_CITY_M, nearestPhoto, photosWithin, subjectFromRoad, subjectOfPhotos, type PlaceSubject } from './place'
import type { MapProvider } from './provider'

const CELL_PX = { phone: 60, other: 80 }
const EMPTY: MapSnapshot = { status: 'loading', view: { lat: 0, lng: 0, zoom: 2 }, size: { w: 0, h: 0 }, pins: [] }
const noSubscribe = () => () => undefined
const ARROW_PX = 80
/** On a phone the sheet covers the lower part: a point below `above` of the height is lifted to `to`. */
const SHEET_LIFT = { above: 0.38, to: 0.2 }
/** A press that moved further than this was a drag, not a click. */
const DRAG_PX = 5

/** What the place card is about: a pin (or cluster), or a point of the map. */
interface OpenPlace {
  key: string
  pin: Pin | null
  subject: PlaceSubject
  photos: readonly Placed[]
  source: PlaceSource | null
}

const sourceOf = (photo: Placed): PlaceSource => ({ id: photo.id, day: photo.taken_at.slice(0, 10) })
const placeOfPin = (pin: Pin): OpenPlace => ({ key: pin.key, pin, subject: subjectOfPhotos(pin.photos), photos: pin.photos, source: sourceOf(pin.photos[0]) })

interface Props {
  provider: MapProvider
  points: readonly MapPoint[]
  api: MapApi
  focusId: string | null
  noLocation: number
  onBrowsePlace: () => void
}

/** The map with its pins, controls and place card. The provider is only drawn into `host`; everything else is ours. */
export function MapCanvas({ provider, points, api, focusId, noLocation, onBrowsePlace }: Props) {
  const { t, tn, locale } = useI18n()
  const { resolved } = useTheme()
  const online = useOnline()
  const phone = useBreakpoint() === 'phone'
  const box = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const press = useRef<{ x: number; y: number } | null>(null)
  const [controller, setController] = useState<MapController | null>(null)
  const [open, setOpen] = useState<OpenPlace | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [byKeyboard, setByKeyboard] = useState(false)
  const [menu, setMenu] = useState<{ anchor: MenuAnchor; pin: Pin } | null>(null)
  const look = useRef({ theme: resolved, lang: locale })
  useEffect(() => {
    look.current = { theme: resolved, lang: locale }
  })
  const cell = phone ? CELL_PX.phone : CELL_PX.other
  const hint = useId()

  useEffect(() => {
    const element = box.current
    const canvas = host.current
    if (!element || !canvas) return
    const next = new MapController(provider, points, cell)
    const measure = () => next.setSize({ w: element.clientWidth, h: element.clientHeight })
    measure()
    if (focusId) {
      const pin = next.focus(focusId)
      if (pin) {
        setOpen(placeOfPin(pin))
        setExpanded(true)
      }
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
  const { status, pins, view, size } = snapshot

  const dateOf = useMemo(() => new Intl.DateTimeFormat(INTL_TAGS[locale], { dateStyle: 'medium', timeZone: 'UTC' }), [locale])

  const show = (place: OpenPlace, keyboard: boolean, grid = false) => {
    setOpen(place)
    setExpanded(grid)
    setByKeyboard(keyboard)
    if (phone && !grid && controller) {
      const y = toScreen(place.subject.road, view, size).y
      if (y > size.h * SHEET_LIFT.above) controller.panBy(0, y - size.h * SHEET_LIFT.to)
    }
  }
  const openPin = (pin: Pin, keyboard: boolean, grid = false) => show(placeOfPin(pin), keyboard, grid)
  const openSpot = (road: LatLng, keyboard: boolean) => {
    if (!controller) return
    const nearest = nearestPhoto(controller.photos, road, NEAR_CITY_M)
    show({ key: `spot:${road.lat}:${road.lng}`, pin: null, subject: subjectFromRoad(road), photos: photosWithin(controller.photos, road, clickRadiusM(road, view)), source: nearest && sourceOf(nearest) }, keyboard)
  }
  /** Closes the card and puts focus back on the pin it was about, or on the map. */
  const closeCard = () => {
    const key = open?.pin?.key
    setOpen(null)
    setExpanded(false)
    const pin = key ? [...(box.current?.querySelectorAll<HTMLElement>('[data-pin]') ?? [])].find((el) => el.dataset.pin === key) : null
    ;(pin ?? box.current)?.focus({ preventScroll: true })
  }
  const zoomIn = (pin: Pin) => {
    controller?.zoomToPin(pin)
    setOpen(null)
    box.current?.focus({ preventScroll: true })
  }
  const openPhoto = (id: string) => {
    if (open) api.open(id, open.photos.map((p) => ({ id: p.id, day: p.taken_at.slice(0, 10) })))
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const onMap = event.target === box.current
    if (event.key === 'Escape' && open) {
      if (expanded) setExpanded(false)
      else closeCard()
      event.stopPropagation()
    } else if (event.key === 'Enter' && onMap) openSpot({ lat: view.lat, lng: view.lng }, true)
    else if (event.key.startsWith('Arrow') && onMap) {
      event.preventDefault()
      controller?.panBy(event.key === 'ArrowLeft' ? -ARROW_PX : event.key === 'ArrowRight' ? ARROW_PX : 0, event.key === 'ArrowUp' ? -ARROW_PX : event.key === 'ArrowDown' ? ARROW_PX : 0)
    } else if (event.key === '+' || event.key === '=') controller?.zoomBy(1)
    else if (event.key === '-') controller?.zoomBy(-1)
    else if (event.key === 'Home') controller?.fitAll()
  }
  // A click on the map itself (not a pin, a control, the card or the provider's own buttons) asks "what is here"; a drag that ends on it does not.
  const onMapClick = (event: MouseEvent<HTMLDivElement>) => {
    const start = press.current
    press.current = null
    if ((event.target as Element).closest('.mp-pin, .mp-ctl, .mp-chip, .pc, .mp-card, a, button') || (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > DRAG_PX)) return
    const rect = event.currentTarget.getBoundingClientRect()
    openSpot(fromScreen({ x: event.clientX - rect.left, y: event.clientY - rect.top }, view, size), false)
  }

  const down = status === 'failed' && online
  const spot = open && !open.pin ? toScreen(open.subject.road, view, size) : null
  return (
    <div className="mp-view" onKeyDown={onKeyDown}>
      {!online && (
        <div className="mp-stat" role="status">
          <Icon name="wifioff" size={16} />
          {t('map.offline')}
        </div>
      )}
      <div
        ref={box}
        className="mp-wrap"
        role="region"
        tabIndex={0}
        aria-label={t('map.region')}
        aria-describedby={hint}
        onPointerDownCapture={(event) => (press.current = { x: event.clientX, y: event.clientY })}
        onClick={onMapClick}
      >
        <div ref={host} className="mp-host" />
        {status !== 'ready' && <div className="mp-skel" />}
        <span className="mp-cross" aria-hidden="true" />
        <p id={hint} className="sr-only">
          {t('card.crosshair')}
        </p>
        {!down && (
          <div className="mp-pins" role="group" aria-label={t('map.region')}>
            {pins.map((pin) => {
              const count = pin.photos.length
              const label = tn('map.pin', count, { place: dateOf.format(Date.parse(pin.photos[0].taken_at)) })
              return (
                <button
                  key={pin.key}
                  type="button"
                  className="mp-pin"
                  data-pin={pin.key}
                  style={{ left: pin.x, top: pin.y, '--ps': `${pinSize(count)}px` } as CSSProperties}
                  aria-label={label}
                  aria-pressed={open?.pin?.key === pin.key}
                  onClick={(event) => openPin(pin, event.detail === 0)}
                  onDoubleClick={() => controller?.zoomTarget(pin) && zoomIn(pin)}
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
            {spot && <span className="mp-spot" role="img" aria-label={t('card.spot_aria')} style={{ left: spot.x, top: spot.y }} />}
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
        {!open && noLocation > 0 && (
          <button type="button" className="mp-chip noloc" onClick={onBrowsePlace}>
            <Icon name="pin" size={16} />
            {tn('map.noloc', noLocation)}
          </button>
        )}
        <div className={open && !phone ? 'mp-ctl shift' : 'mp-ctl'}>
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
        {open && (
          <PlaceCard
            key={open.key}
            subject={open.subject}
            nearby={!open.pin}
            photos={open.photos}
            source={open.source}
            provider={provider}
            lookup={provider}
            online={online}
            sheet={phone}
            expanded={expanded}
            keyboard={byKeyboard}
            onExpand={() => setExpanded(true)}
            onBack={() => setExpanded(false)}
            onClose={closeCard}
            onOpenPhoto={openPhoto}
            onZoomIn={open.pin && controller?.zoomTarget(open.pin) ? () => open.pin && zoomIn(open.pin) : undefined}
          />
        )}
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
            { label: tn('map.show_n', menu.pin.photos.length), icon: 'image', onSelect: () => openPin(menu.pin, true, true) },
          ]}
        />
      )}
    </div>
  )
}
