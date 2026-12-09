import type { LatLng } from './mercator'
import type { MapProvider } from './provider'

/** The `geo:` link a phone's own maps app handles (WGS-84, as the scheme requires). */
function geoUrl(wgs: LatLng, name: string): string {
  const at = `${wgs.lat.toFixed(6)},${wgs.lng.toFixed(6)}`
  return `geo:${at}?q=${at}(${encodeURIComponent(name)})`
}

/** The Directions link of a place: the chosen provider's route planner, or `geo:` on a touch device when there is no provider; null otherwise. */
export function directionsHref(provider: MapProvider | null, wgs: LatLng, name: string, touch: boolean): string | null {
  if (provider) return provider.directionsUrl(wgs, name)
  return touch ? geoUrl(wgs, name) : null
}
