import type { ProviderId } from '../api/maps'
import type { Bounds, Gps } from '../api/photos'
import type { Locale } from '../i18n/locale'
import type { LatLng, MapView, Size } from './mercator'

export interface MapOptions {
  theme: 'light' | 'dark'
  lang: Locale
  view: MapView
  /** False for the small map of the lightbox: no pan, zoom or keyboard. */
  interactive: boolean
}

/** One drawn map. The UI keeps its own pins above it, so a provider only draws tiles and reports where the camera is. */
export interface MapHandle {
  getView: () => MapView
  setView: (view: MapView) => void
  /** Calls `listener` when the camera stops moving (after a pan or a zoom, never during). */
  onSettled: (listener: () => void) => void
  destroy: () => void
}

/** What the UI needs from a map service: the only thing that differs between Google Maps, AMap and later Apple Maps. */
export interface MapProvider {
  id: ProviderId
  /** Highest zoom the tiles go to. */
  maxZoom: number
  /** Where a photo goes on this provider's road map (design section 7). */
  position: (gps: Gps) => LatLng
  /** The WGS-84 rectangle a map of `size` px shows at `view`. The camera is in the provider's own coordinates, so a GCJ-02 map is converted back (`west > east` crosses the antimeridian). */
  bounds: (view: MapView, size: Size) => Bounds
  /** Loads the provider's SDK; nothing is requested from the provider before this is called. */
  load: () => Promise<void>
  create: (element: HTMLElement, options: MapOptions) => MapHandle
  /** Calls `listener` when the provider says the key was rejected (wrong referrer or domain, API not enabled, billing); at once if it already did. Returns the unsubscribe. */
  onKeyRejected: (listener: () => void) => () => void
  /** The provider's name for a WGS-84 point (a street, a landmark) and its formatted address; rejects when it cannot tell. Needs `load()` first. */
  reverseGeocode: (wgs: LatLng, lang: Locale) => Promise<Geocoded>
  /** The provider's own route planner with `wgs` as the destination and no start, so the provider uses the person's location. Pure: no request. */
  directionsUrl: (wgs: LatLng, name: string) => string
}

export interface Geocoded {
  /** The most specific named area, or null when the result has only an address. */
  title: string | null
  address: string
}

/**
 * GCJ-02 for mainland China, else WGS-84: AMap and Google's road map draw on GCJ-02 there. The server sends the
 * GCJ-02 pair only for mainland points. (Google satellite would need WGS-84; this app shows road maps only.)
 */
export function roadPosition(gps: Gps): LatLng {
  return { lat: gps.gcj02_latitude ?? gps.latitude, lng: gps.gcj02_longitude ?? gps.longitude }
}

/** A one-way signal that stays raised: a listener added after the key was rejected still hears it. */
export function rejectionSignal() {
  const listeners = new Set<() => void>()
  let raised = false
  return {
    raise: () => {
      raised = true
      listeners.forEach((listener) => listener())
    },
    listen: (listener: () => void) => {
      if (raised) listener()
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
  }
}
