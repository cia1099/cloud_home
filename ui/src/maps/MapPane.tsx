import { useEffect, useId, useImperativeHandle, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type MouseEvent, type Ref } from 'react'
import { thumbnailUrl } from '../api/files'
import type { MapPoint } from '../api/photos'
import { Icon } from '../components/Icon'
import type { Anchor } from '../components/floating'
import { Menu } from '../components/Menu'
import { INTL_TAGS } from '../i18n/locale'
import { useI18n } from '../i18n/useI18n'
import { useOfflineNote } from '../shell/offlineNote'
import { useOnline } from '../shell/useOnline'
import { useTheme } from '../theme/useTheme'
import { readCamera, saveCamera } from './camera'
import { pinSize, type Pin } from './cluster'
import { MapController, type MapSnapshot } from './controller'
import type { PinMark } from './link'
import { MapCard } from './MapCard'
import { fromScreen, toScreen, type LatLng } from './mercator'
import { MAPS_GUIDE_URL, PROVIDER_LABEL } from './choice'
import type { MapProvider } from './provider'

const EMPTY: MapSnapshot = { status: 'loading', view: { lat: 0, lng: 0, zoom: 2 }, size: { w: 0, h: 0 }, pins: [], bounds: null }
const noSubscribe = () => () => undefined
const ARROW_PX = 80
/** A press that moved further than this was a drag, not a click. */
const DRAG_PX = 5
const NO_MARK: PinMark = { hot: false, open: false, selected: 0 }

export interface MapPaneHandle {
  /** Puts focus on the pin with this key, or on the map itself. */
  focus: (key: string | null) => void
}

interface Props {
  ref?: Ref<MapPaneHandle>
  provider: MapProvider
  points: readonly MapPoint[]
  /** Centre on this photo and open its place (from the lightbox's Open in Map). */
  focusId: string | null
  noLocation: number
  phone: boolean
  /** The chip and the controls stand higher, above the selection's action bar. */
  lifted: boolean
  /** How each pin is marked: linked hover, open place, selected photos. */
  marks: ReadonlyMap<string, PinMark>
  /** The marker of a clicked point (in road coordinates); null when the open place is a pin. */
  spot: LatLng | null
  onController: (controller: MapController) => void
  onBrowsePlace: () => void
  onPin: (pin: Pin, keyboard: boolean) => void
  /** Cmd/Ctrl-click, Shift-click, or "Select These Photos" on a pin: toggles all its photos in the selection. */
  onPinSelect: (pin: Pin) => void
  /** The pointer or focus is on a pin: the photos in the grid light up. */
  onPinHot: (pin: Pin | null) => void
  onSpot: (road: LatLng, keyboard: boolean) => void
  /** The map opened on a photo: the pin that holds it. */
  onFocused: (pin: Pin) => void
}

/** The map: the provider's tiles, our own pins, controls and chips. What the pins are about is decided by the split view around it. */
export function MapPane({ ref, provider, points, focusId, noLocation, phone, lifted, marks, spot, onController, onBrowsePlace, onPin, onPinSelect, onPinHot, onSpot, onFocused }: Props) {
  const { t, tn, locale } = useI18n()
  const { resolved } = useTheme()
  const online = useOnline()
  useOfflineNote(t('map.offline'))
  const box = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const press = useRef<{ x: number; y: number } | null>(null)
  const [controller, setController] = useState<MapController | null>(null)
  const [menu, setMenu] = useState<{ anchor: Anchor; pin: Pin } | null>(null)
  const latest = useRef({ look: { theme: resolved, lang: locale }, points, onController, onFocused })
  useEffect(() => {
    latest.current = { look: { theme: resolved, lang: locale }, points, onController, onFocused }
  })
  const cell = phone ? 60 : 80
  const hint = useId()

  useImperativeHandle(ref, () => ({
    focus: (key) => {
      const pin = key ? [...(box.current?.querySelectorAll<HTMLElement>('[data-pin]') ?? [])].find((el) => el.dataset.pin === key) : null
      ;(pin ?? box.current)?.focus({ preventScroll: true })
    },
  }))

  useEffect(() => {
    const element = box.current
    const canvas = host.current
    if (!element || !canvas) return
    const next = new MapController(provider, latest.current.points, cell, readCamera(provider.id))
    const measure = () => next.setSize({ w: element.clientWidth, h: element.clientHeight })
    measure()
    if (focusId) {
      const pin = next.focus(focusId)
      if (pin) latest.current.onFocused(pin)
    }
    setController(next)
    latest.current.onController(next)
    void next.attach(canvas, latest.current.look)
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => {
      observer.disconnect()
      next.destroy()
    }
  }, [provider, cell, focusId])

  useEffect(() => controller?.setPoints(points), [controller, points])
  useEffect(() => controller?.setBottomChip(phone && noLocation > 0, lifted), [controller, phone, noLocation, lifted])
  useEffect(() => controller?.setLook({ theme: resolved, lang: locale }), [controller, resolved, locale])

  const snapshot = useSyncExternalStore(controller?.subscribe ?? noSubscribe, () => controller?.getSnapshot() ?? EMPTY)
  const { status, pins, view, size } = snapshot
  // The map reopens where it was left: every settled camera is remembered on this device.
  useEffect(() => {
    if (status === 'ready' && size.w > 0) saveCamera(provider.id, view)
  }, [status, size.w, view, provider.id])
  const dateOf = useMemo(() => new Intl.DateTimeFormat(INTL_TAGS[locale], { dateStyle: 'medium', timeZone: 'UTC' }), [locale])

  const onKeyDown = (event: KeyboardEvent) => {
    const onMap = event.target === box.current
    if (event.key === 'Enter' && onMap) onSpot({ lat: view.lat, lng: view.lng }, true)
    else if (event.key.startsWith('Arrow') && onMap) {
      event.preventDefault()
      controller?.panBy(event.key === 'ArrowLeft' ? -ARROW_PX : event.key === 'ArrowRight' ? ARROW_PX : 0, event.key === 'ArrowUp' ? -ARROW_PX : event.key === 'ArrowDown' ? ARROW_PX : 0)
    } else if (event.key === '+' || event.key === '=') controller?.zoomBy(1)
    else if (event.key === '-') controller?.zoomBy(-1)
    else if (event.key === 'Home') controller?.fitAll()
  }
  // A click on the map itself (not a pin, a control or the provider's own buttons) asks "what is here"; a drag that ends on it does not.
  const onMapClick = (event: MouseEvent<HTMLDivElement>) => {
    const start = press.current
    press.current = null
    if ((event.target as Element).closest('.mp-pin, .mp-ctl, .mp-chip, .mp-card, a, button') || (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > DRAG_PX)) return
    const rect = event.currentTarget.getBoundingClientRect()
    onSpot(fromScreen({ x: event.clientX - rect.left, y: event.clientY - rect.top }, view, size), false)
  }

  const rejected = status === 'rejected'
  const down = rejected || (status === 'failed' && online)
  const spotAt = spot ? toScreen(spot, view, size) : null
  return (
    <div className="mp-view">
      <div ref={box} className="mp-wrap" role="region" tabIndex={0} aria-label={t('map.region')} aria-describedby={hint} onKeyDown={onKeyDown} onPointerDownCapture={(event) => (press.current = { x: event.clientX, y: event.clientY })} onClick={onMapClick}>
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
              const mark = marks.get(pin.key) ?? NO_MARK
              const place = dateOf.format(Date.parse(pin.photos[0].taken_at))
              const label = mark.selected > 0 ? tn('split.pin_sel', count, { place, k: mark.selected }) : tn('map.pin', count, { place })
              const cls = ['mp-pin', mark.hot ? 'hot' : '', mark.open ? 'open' : '', mark.selected > 0 ? 'sel' : ''].filter(Boolean).join(' ')
              return (
                <button
                  key={pin.key}
                  type="button"
                  className={cls}
                  data-pin={pin.key}
                  style={{ left: pin.x, top: pin.y, '--ps': `${pinSize(count)}px` } as CSSProperties}
                  aria-label={label}
                  aria-pressed={mark.open}
                  onClick={(event) => (event.metaKey || event.ctrlKey || event.shiftKey ? onPinSelect(pin) : onPin(pin, event.detail === 0))}
                  onDoubleClick={() => controller?.zoomToPin(pin)}
                  onPointerEnter={() => onPinHot(pin)}
                  onPointerLeave={() => onPinHot(null)}
                  onFocus={() => onPinHot(pin)}
                  onBlur={() => onPinHot(null)}
                  onContextMenu={(event) => {
                    event.preventDefault()
                    setMenu({ anchor: { x: event.clientX, y: event.clientY }, pin })
                  }}
                >
                  <span className={count > 1 ? 'mp-th stack' : 'mp-th'} style={{ backgroundImage: `url(${thumbnailUrl(pin.photos[0].id, 256)})` }} />
                  {(count > 1 || mark.selected > 0) && (
                    <span className="mp-bdg">
                      {mark.selected > 0 && <Icon name="check" size={12} />}
                      {mark.selected > 0 ? mark.selected : count}
                    </span>
                  )}
                  <span className="mp-lbl">{label}</span>
                </button>
              )
            })}
            {spotAt && <span className="mp-spot" role="img" aria-label={t('card.spot_aria')} style={{ left: spotAt.x, top: spotAt.y }} />}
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
        {noLocation > 0 && (
          <button type="button" className="mp-chip noloc" onClick={onBrowsePlace}>
            <Icon name="pin" size={16} />
            {tn('map.noloc', noLocation)}
          </button>
        )}
        <div className="mp-ctl">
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
        {rejected && (
          <MapCard icon="alert" tone="warn" title={t('map.key_title', { provider: t(PROVIDER_LABEL[provider.id]) })}>
            <p>{t('map.key_text')}</p>
            <div className="mp-btns">
              <button type="button" className="btn" onClick={onBrowsePlace}>
                {t('map.err_place')}
              </button>
              <a className="btn pri" href={MAPS_GUIDE_URL} target="_blank" rel="noopener noreferrer">
                {t('map.key_guide')}
                <Icon name="external" size={14} />
              </a>
            </div>
          </MapCard>
        )}
        {down && !rejected && (
          <MapCard icon="alert" tone="warn" title={t('map.err_title')}>
            <p>{t('map.err_text')}</p>
            <div className="mp-btns">
              <button type="button" className="btn" onClick={onBrowsePlace}>
                {t('map.err_place')}
              </button>
              <button type="button" className="btn pri" onClick={() => controller && void controller.attach(host.current as HTMLElement, latest.current.look)}>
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
            { label: t('split.select_these'), icon: 'check', onSelect: () => onPinSelect(menu.pin) },
          ]}
        />
      )}
    </div>
  )
}
