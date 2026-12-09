import type { ProviderId } from '../api/maps'
import type { Gps } from '../api/photos'
import type { Locale } from '../i18n/locale'
import type { LatLng, MapView } from './mercator'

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
  /** Loads the provider's SDK; nothing is requested from the provider before this is called. */
  load: () => Promise<void>
  create: (element: HTMLElement, options: MapOptions) => MapHandle
}

/**
 * GCJ-02 for mainland China, else WGS-84: AMap and Google's road map draw on GCJ-02 there. The server sends the
 * GCJ-02 pair only for mainland points. (Google satellite would need WGS-84; this app shows road maps only.)
 */
export function roadPosition(gps: Gps): LatLng {
  return { lat: gps.gcj02_latitude ?? gps.latitude, lng: gps.gcj02_longitude ?? gps.longitude }
}
