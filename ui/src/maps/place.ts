// What a place card is about, computed without React (design/photos-map-spec.md section 12).
import type { Gps } from '../api/photos'
import type { Placed } from './cluster'
import { fromRoad } from './gcj02'
import { metersPerPixel, type LatLng, type MapView } from './mercator'
import { roadPosition } from './provider'

/** A card's place in both coordinate systems: `wgs` is what is shown and sent to a provider's lookup and route planner, `road` is where the map draws it. */
export interface PlaceSubject {
  wgs: LatLng
  road: LatLng
}

/** Nearby photos reach at least this far (also the lightbox card's radius). */
export const MIN_RADIUS_M = 100
const CLICK_RADIUS_PX = 48
/** Beyond this the nearest photo says nothing about a place ("Near Lisbon"). */
export const NEAR_CITY_M = 50_000
const EARTH_RADIUS_M = 6_371_000

export const subjectFromRoad = (road: LatLng): PlaceSubject => ({ road, wgs: fromRoad(road) })
export const subjectFromGps = (gps: Gps): PlaceSubject => ({ road: roadPosition(gps), wgs: { lat: gps.latitude, lng: gps.longitude } })

/** The pin's centre: the mean position of its photos. */
export const subjectOfPhotos = (photos: readonly Placed[]): PlaceSubject =>
  subjectFromRoad({ lat: photos.reduce((sum, p) => sum + p.lat, 0) / photos.length, lng: photos.reduce((sum, p) => sum + p.lng, 0) / photos.length })

/** Great-circle distance in metres. */
export function distanceM(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h))
}

/** How far around a clicked point photos count as "nearby": 48 screen px, but at least 100 m. */
export function clickRadiusM(at: LatLng, view: MapView): number {
  return Math.max(MIN_RADIUS_M, CLICK_RADIUS_PX * metersPerPixel(at.lat, view.zoom))
}

/** The photos within `radiusM` of `at`, keeping the order of `photos` (newest first). */
export const photosWithin = (photos: readonly Placed[], at: LatLng, radiusM: number): Placed[] => photos.filter((p) => distanceM(p, at) <= radiusM)

/** The photo closest to `at` within `maxM`, if any. */
export function nearestPhoto(photos: readonly Placed[], at: LatLng, maxM: number): Placed | null {
  let best: Placed | null = null
  let bestM = maxM
  for (const photo of photos) {
    const d = distanceM(photo, at)
    if (d <= bestM) [best, bestM] = [photo, d]
  }
  return best
}

