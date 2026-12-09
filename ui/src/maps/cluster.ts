// Clusters photo points into thumbnail pins in screen space (design/photos-map-spec.md section 3).
import { toScreen, type LatLng, type MapView, type Size } from './mercator'

/** A photo placed on the map; `lat`/`lng` are in the provider's coordinate system. */
export interface Placed extends LatLng {
  id: string
  taken_at: string
}

export interface Pin {
  /** The newest photo's id: stable while the cluster keeps its newest photo. */
  key: string
  /** Mean position on screen. */
  x: number
  y: number
  /** The photos of the cluster, newest first. */
  photos: readonly Placed[]
}

/** Pin edge in px by photo count: 44, 48, 56, 64 (design section 3). */
export function pinSize(count: number): number {
  return count >= 100 ? 64 : count >= 10 ? 56 : count >= 2 ? 48 : 44
}

/**
 * One pin per grid cell of `cell` px that has photos in or near the viewport, at the mean position of its photos.
 * `photos` are newest first, so the first photo of a cell is its newest. At most `maxPins` pins, the biggest clusters first.
 */
export function clusterPins(photos: readonly Placed[], view: MapView, size: Size, cell: number, maxPins: number): Pin[] {
  const margin = cell
  const cells = new Map<string, { sx: number; sy: number; photos: Placed[] }>()
  for (const photo of photos) {
    const { x, y } = toScreen(photo, view, size)
    if (x < -margin || y < -margin || x > size.w + margin || y > size.h + margin) continue
    const key = `${Math.floor(x / cell)}:${Math.floor(y / cell)}`
    const entry = cells.get(key)
    if (entry) {
      entry.sx += x
      entry.sy += y
      entry.photos.push(photo)
    } else cells.set(key, { sx: x, sy: y, photos: [photo] })
  }
  return [...cells.values()]
    .sort((a, b) => b.photos.length - a.photos.length)
    .slice(0, maxPins)
    .map((c) => ({ key: c.photos[0].id, x: c.sx / c.photos.length, y: c.sy / c.photos.length, photos: c.photos }))
}
