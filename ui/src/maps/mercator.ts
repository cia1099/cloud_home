// Web Mercator, the projection of every map provider here. The UI places its own pins with it, so one pin design serves all providers.
export interface LatLng {
  lat: number
  lng: number
}

export interface MapView extends LatLng {
  zoom: number
}

export interface Size {
  w: number
  h: number
}

/** Pixels of the whole world at zoom 0. */
const TILE = 256
const MAX_LAT = 85.0511287798
export const MIN_ZOOM = 1

const clampLat = (lat: number) => Math.max(-MAX_LAT, Math.min(MAX_LAT, lat))

/** Position in world pixels at `zoom` (x grows to the east, y to the south). */
function toWorld({ lat, lng }: LatLng, zoom: number): { x: number; y: number } {
  const scale = TILE * 2 ** zoom
  const sin = Math.sin((clampLat(lat) * Math.PI) / 180)
  return { x: ((lng + 180) / 360) * scale, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale }
}

function fromWorld(x: number, y: number, zoom: number): LatLng {
  const scale = TILE * 2 ** zoom
  return { lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / scale))) * 180) / Math.PI, lng: (x / scale) * 360 - 180 }
}

/** Where a point sits in a map of `size` px showing `view`. */
export function toScreen(point: LatLng, view: MapView, size: Size): { x: number; y: number } {
  const p = toWorld(point, view.zoom)
  const c = toWorld(view, view.zoom)
  return { x: p.x - c.x + size.w / 2, y: p.y - c.y + size.h / 2 }
}

/** The point under screen position `at` in a map of `size` px showing `view` (the inverse of `toScreen`). */
export function fromScreen(at: { x: number; y: number }, view: MapView, size: Size): LatLng {
  const c = toWorld(view, view.zoom)
  return fromWorld(at.x - size.w / 2 + c.x, at.y - size.h / 2 + c.y, view.zoom)
}

/** Metres one screen pixel covers at `lat` and `zoom`. */
export function metersPerPixel(lat: number, zoom: number): number {
  return (2 * Math.PI * EARTH_RADIUS_M * Math.cos((lat * Math.PI) / 180)) / (TILE * 2 ** zoom)
}

/** The view that shows all `points` inside `padding` px (`bottom` px at the bottom edge) at the highest whole zoom (at most `maxZoom`); a single place gets `maxZoom`. */
export function fitView(points: readonly LatLng[], size: Size, padding: number, maxZoom: number, bottom = padding): MapView {
  if (points.length === 0) return { lat: 20, lng: 0, zoom: MIN_ZOOM }
  const world = points.map((p) => toWorld(p, 0))
  const [minX, maxX] = [Math.min(...world.map((p) => p.x)), Math.max(...world.map((p) => p.x))]
  const [minY, maxY] = [Math.min(...world.map((p) => p.y)), Math.max(...world.map((p) => p.y))]
  const room = { w: Math.max(1, size.w - 2 * padding), h: Math.max(1, size.h - padding - bottom) }
  const fit = Math.min(room.w / Math.max(maxX - minX, 1e-9), room.h / Math.max(maxY - minY, 1e-9))
  const zoom = Math.max(MIN_ZOOM, Math.min(maxZoom, Math.floor(Math.log2(fit))))
  // The camera sits below the middle of the points by half of the extra bottom room, so they show that much higher.
  return { ...fromWorld((minX + maxX) / 2, (minY + maxY) / 2 + (bottom - padding) / 2 / 2 ** zoom, 0), zoom }
}

const EARTH_RADIUS_M = 6_371_000

/** Largest distance between two of the points along either axis, in metres (small areas: a good enough measure). */
export function spanMeters(points: readonly LatLng[]): number {
  if (points.length < 2) return 0
  const lats = points.map((p) => p.lat)
  const lngs = points.map((p) => p.lng)
  const dLat = ((Math.max(...lats) - Math.min(...lats)) * Math.PI) / 180
  const dLng = ((Math.max(...lngs) - Math.min(...lngs)) * Math.PI) / 180
  const midLat = (((Math.max(...lats) + Math.min(...lats)) / 2) * Math.PI) / 180
  return EARTH_RADIUS_M * Math.max(dLat, dLng * Math.cos(midLat))
}
