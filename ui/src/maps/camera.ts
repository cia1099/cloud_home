import type { ProviderId } from '../api/maps'
import type { MapView } from './mercator'

const KEY = 'photos.map'

/** What is remembered of the map on this device until another account signs in: where it looked, on which provider's coordinates. */
interface Saved extends MapView {
  provider: ProviderId
}

/** The saved view if it is well-formed and was saved on this provider (coordinates differ between providers); else null. */
export function parseCamera(raw: string | null, provider: ProviderId): MapView | null {
  if (raw === null) return null
  try {
    const v = JSON.parse(raw) as Partial<Saved> | null
    if (!v || v.provider !== provider || !Number.isFinite(v.lat) || !Number.isFinite(v.lng) || !Number.isFinite(v.zoom)) return null
    return { lat: v.lat as number, lng: v.lng as number, zoom: v.zoom as number }
  } catch {
    return null
  }
}

export const readCamera = (provider: ProviderId): MapView | null => parseCamera(localStorage.getItem(KEY), provider)

export const forgetCamera = (): void => localStorage.removeItem(KEY)

export function saveCamera(provider: ProviderId, view: MapView): void {
  localStorage.setItem(KEY, JSON.stringify({ provider, lat: view.lat, lng: view.lng, zoom: view.zoom } satisfies Saved))
}
