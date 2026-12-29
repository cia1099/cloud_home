// The Map view's logic without React: the camera, the provider's map, and the pins computed from them.
import type { Bounds, MapPoint } from '../api/photos'
import { clusterPins, type Pin, type Placed } from './cluster'
import { fitView, fromScreen, MIN_ZOOM, spanMeters, type MapView, type Size } from './mercator'
import type { MapHandle, MapOptions, MapProvider } from './provider'

/** Photos closer together than this cannot be told apart by zooming: the card offers no Zoom In. */
const SAME_PLACE_M = 25
const FIT_PADDING = 64
/** The bottom padding while a chip lies over that edge: the chip's 76 px, half a pin and 8 px. */
const CHIP_PADDING = 112
/** While photos are selected under a collapsed sheet the chip sits this much higher, above the action bar. */
const CHIP_LIFT = 80
const MAX_PINS = 60

export type MapStatus = 'loading' | 'ready' | 'failed' | 'rejected'

export interface MapSnapshot {
  status: MapStatus
  view: MapView
  size: Size
  pins: readonly Pin[]
  /** What the map shows, in WGS-84; null until the map has a size. */
  bounds: Bounds | null
}

export type Look = Pick<MapOptions, 'theme' | 'lang'>

/**
 * Owns the camera: the provider's map follows it, and the pins are computed from it, so they also work while the
 * provider is still loading or cannot be reached (offline). Coordinates are used here only to place pins.
 */
export class MapController {
  /** Every geotagged photo, newest first, at its position on this provider's map. */
  photos: readonly Placed[]
  private readonly provider: MapProvider
  private readonly cell: number
  private element: HTMLElement | null = null
  private handle: MapHandle | null = null
  private look: Look | null = null
  private snapshot: MapSnapshot
  private readonly listeners = new Set<() => void>()
  private generation = 0
  private stopListening: (() => void) | null = null
  /** The person moved the camera: a later resize no longer re-fits all photos. */
  private touched = false
  private bottom = FIT_PADDING

  /** `start` is where the person left the map last time: the camera opens there and is not re-fitted. */
  constructor(provider: MapProvider, points: readonly MapPoint[], cell: number, start: MapView | null) {
    this.provider = provider
    this.cell = cell
    this.photos = this.place(points)
    this.touched = start !== null
    this.snapshot = { status: 'loading', view: start ?? fitView([], { w: 1, h: 1 }, 0, provider.maxZoom), size: { w: 0, h: 0 }, pins: [], bounds: null }
  }

  private place(points: readonly MapPoint[]): Placed[] {
    return points.map((p) => ({ id: p.id, taken_at: p.taken_at, ...this.provider.position(p.gps) }))
  }

  /** The library changed (a photo was trashed, uploaded): the camera stays, the pins are computed again. */
  setPoints(points: readonly MapPoint[]) {
    this.photos = this.place(points)
    this.publish({})
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  getSnapshot = (): MapSnapshot => this.snapshot

  private publish(patch: Partial<MapSnapshot>) {
    const next = { ...this.snapshot, ...patch }
    const sized = next.size.w > 0 && next.size.h > 0
    this.snapshot = { ...next, pins: sized ? clusterPins(this.photos, next.view, next.size, this.cell, MAX_PINS) : [], bounds: sized ? this.provider.bounds(next.view, next.size) : null }
    this.listeners.forEach((listener) => listener())
  }

  /** Draws the provider's map into `element`; a failed load leaves the pins on the plain background. */
  async attach(element: HTMLElement, look: Look): Promise<void> {
    this.element = element
    this.look = look
    const run = ++this.generation
    this.stopListening?.()
    this.stopListening = this.provider.onKeyRejected(() => this.publish({ status: 'rejected' }))
    try {
      await this.provider.load()
    } catch {
      if (run === this.generation) this.publish({ status: 'failed' })
      return
    }
    if (run !== this.generation) return
    this.create()
  }

  private create() {
    if (!this.element || !this.look) return
    this.handle = this.provider.create(this.element, { ...this.look, view: this.snapshot.view, interactive: true })
    this.handle.onSettled(() => {
      if (!this.handle) return
      const view = this.handle.getView()
      const was = this.snapshot.view
      if (Math.abs(view.lat - was.lat) + Math.abs(view.lng - was.lng) + Math.abs(view.zoom - was.zoom) > 1e-6) this.touched = true
      this.publish({ view })
    })
    if (this.snapshot.status !== 'rejected') this.publish({ status: 'ready' })
  }

  /** Light or dark and the language are fixed when a map is created, so a change draws a new one at the same place. */
  setLook(look: Look) {
    if (this.look?.theme === look.theme && this.look.lang === look.lang) return
    this.look = look
    if (!this.handle) return
    this.handle.destroy()
    this.create()
  }

  /** A map with no room (the phone's sheet covers it entirely) keeps the last size, and with it the last area. */
  setSize(size: Size) {
    if (size.w <= 0 || size.h <= 0) return
    this.publish({ size })
    if (!this.touched && this.photos.length > 0) this.fitAll()
  }

  /**
   * A chip over the bottom edge (the phone's "no location") needs more room there, so that no pin opens under it.
   * A lifted chip counts from the next fit on: selecting never moves the map.
   */
  setBottomChip(shown: boolean, lifted: boolean) {
    this.bottom = shown ? CHIP_PADDING + (lifted ? CHIP_LIFT : 0) : FIT_PADDING
    if (!lifted && !this.touched && this.photos.length > 0 && this.snapshot.size.h > 0) this.fitAll()
  }

  private fit(photos: readonly Placed[]): MapView {
    return fitView(photos, this.snapshot.size, FIT_PADDING, this.provider.maxZoom - 1, this.bottom)
  }

  setView(view: MapView) {
    this.handle?.setView(view)
    this.publish({ view })
  }

  zoomBy(delta: number) {
    this.touched = true
    const { view } = this.snapshot
    this.setView({ ...view, zoom: Math.max(MIN_ZOOM, Math.min(this.provider.maxZoom, view.zoom + delta)) })
  }

  fitAll() {
    this.setView(this.fit(this.photos))
  }

  /** Zooms and moves the map to fit the photos with these ids (ids without a location are ignored). */
  fitPhotos(ids: ReadonlySet<string>) {
    const chosen = this.photos.filter((p) => ids.has(p.id))
    if (chosen.length === 0) return
    this.touched = true
    this.setView(this.fit(chosen))
  }

  /** From now on the map moves only when the person moves it (a resize no longer re-fits all photos). */
  keepView() {
    this.touched = true
  }

  /** Moves the camera by a screen distance (arrow keys, and lifting a point above a phone's sheet). */
  panBy(dx: number, dy: number) {
    const { view, size } = this.snapshot
    this.touched = true
    this.setView({ ...fromScreen({ x: size.w / 2 + dx, y: size.h / 2 + dy }, view, size), zoom: view.zoom })
  }

  /** The view that separates a pin's photos, or null when zooming cannot (they are within about 25 m, or already apart). */
  zoomTarget(pin: Pin): MapView | null {
    if (spanMeters(pin.photos) < SAME_PLACE_M) return null
    const fit = this.fit(pin.photos)
    return fit.zoom > this.snapshot.view.zoom ? fit : null
  }

  zoomToPin(pin: Pin) {
    const target = this.zoomTarget(pin)
    this.touched = true
    if (target) this.setView(target)
  }

  /** Centres a photo at street level; returns the pin that holds it afterwards, if any. */
  focus(id: string): Pin | null {
    const photo = this.photos.find((p) => p.id === id)
    if (!photo) return null
    this.touched = true
    this.setView({ lat: photo.lat, lng: photo.lng, zoom: this.provider.maxZoom - 3 })
    return this.snapshot.pins.find((pin) => pin.photos.some((p) => p.id === id)) ?? null
  }

  destroy() {
    this.generation += 1
    this.stopListening?.()
    this.handle?.destroy()
    this.handle = null
    this.listeners.clear()
  }
}
