// The visible area of the map and the photos in it (design/photos-map-spec.md section 13.3), without React.
import type { Bounds, MapPoint } from '../api/photos'
import { fromRoad } from './gcj02'
import { fromScreen, type MapView, type Size } from './mercator'

/** The whole world: the area of the grid when the map cannot be shown (every geotagged photo). */
export const WORLD: Bounds = { south: -90, west: -180, north: 90, east: 180 }

/** Longitude folded into [-180, 180). */
const wrap = (lng: number): number => ((((lng + 180) % 360) + 360) % 360) - 180

/**
 * The WGS-84 rectangle a map of `size` px shows at `view`. The view is in the provider's road coordinates (GCJ-02
 * inside mainland China), so the corners are converted back; a rectangle wider than the world is the whole world,
 * and one that crosses the antimeridian has `west > east`.
 */
export function roadBounds(view: MapView, size: Size): Bounds {
  const corners = [
    fromRoad(fromScreen({ x: 0, y: 0 }, view, size)),
    fromRoad(fromScreen({ x: size.w, y: 0 }, view, size)),
    fromRoad(fromScreen({ x: 0, y: size.h }, view, size)),
    fromRoad(fromScreen({ x: size.w, y: size.h }, view, size)),
  ]
  const lats = corners.map((c) => c.lat)
  const west = Math.min(corners[0].lng, corners[2].lng)
  const east = Math.max(corners[1].lng, corners[3].lng)
  const base = { south: Math.min(...lats), north: Math.max(...lats) }
  return east - west >= 360 ? { ...base, west: -180, east: 180 } : { ...base, west: wrap(west), east: wrap(east) }
}

/** Whether a WGS-84 point is inside `bounds` (edges included). */
export function inBounds(bounds: Bounds, lat: number, lng: number): boolean {
  if (lat < bounds.south || lat > bounds.north) return false
  return bounds.west <= bounds.east ? lng >= bounds.west && lng <= bounds.east : lng >= bounds.west || lng <= bounds.east
}

/** The photos of `points` (newest first) inside `bounds`, in the same order. */
export const photosInArea = (points: readonly MapPoint[], bounds: Bounds): MapPoint[] => points.filter((p) => inBounds(bounds, p.gps.latitude, p.gps.longitude))
