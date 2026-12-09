import { toRoad } from './gcj02'
import type { LatLng } from './mercator'
import type { MapProvider } from './provider'

/** Which service a Directions link opens: the chosen provider, Apple Maps, or the phone's own maps app (`geo:`). */
export type DirectionsKind = 'provider' | 'apple' | 'geo'

export interface DirectionsLink {
  kind: DirectionsKind
  href: string
}

/** iPhone, iPad (iPadOS 13+ sends a Macintosh user agent) and Mac: where `https://maps.apple.com/` opens Apple Maps. */
export function isApple(userAgent: string): boolean {
  return /iPhone|iPad|iPod|Macintosh/.test(userAgent)
}

/** The `geo:` link a phone's own maps app handles (WGS-84, as the scheme requires). */
function geoUrl(wgs: LatLng, name: string): string {
  const at = `${wgs.lat.toFixed(6)},${wgs.lng.toFixed(6)}`
  return `geo:${at}?q=${at}(${encodeURIComponent(name)})`
}

/** Apple Maps directions to the spot, by car, with no `saddr` so it starts from the current location. Apple Maps draws on GCJ-02 in mainland China, like AMap. */
function appleUrl(wgs: LatLng): string {
  const { lat, lng } = toRoad(wgs)
  return `https://maps.apple.com/?daddr=${lat.toFixed(6)},${lng.toFixed(6)}&dirflg=d`
}

/**
 * The Directions links of a place, first = primary. On Apple devices Apple Maps is always offered: after the chosen
 * provider's route planner, or alone when none is configured. Otherwise `geo:` on a touch device when there is no
 * provider. Empty when nothing can open (a desktop browser with no provider).
 */
export function directionsLinks(provider: MapProvider | null, wgs: LatLng, name: string, touch: boolean, apple: boolean): DirectionsLink[] {
  const links: DirectionsLink[] = []
  if (provider) links.push({ kind: 'provider', href: provider.directionsUrl(wgs, name) })
  if (apple) links.push({ kind: 'apple', href: appleUrl(wgs) })
  else if (!provider && touch) links.push({ kind: 'geo', href: geoUrl(wgs, name) })
  return links
}
