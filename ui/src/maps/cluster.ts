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

/** The badge of a pin sticks out this far past its top and end corner. */
const BADGE_PX = 9

interface Group {
  sx: number
  sy: number
  /** Positions in `photos`, ascending: newest first. */
  members: number[]
}

/** What a group's pin covers on screen, badge included. */
function box(g: Group) {
  const n = g.members.length
  const x = g.sx / n
  const y = g.sy / n
  const half = pinSize(n) / 2
  return { left: x - half, right: x + half + BADGE_PX, top: y - half - BADGE_PX, bottom: y + half }
}

/** Merges groups whose pins would cover each other, again and again until none do. */
function mergeOverlapping(groups: Group[]): Group[] {
  for (let i = 0; i < groups.length; i++) {
    for (let j = i + 1; j < groups.length; j++) {
      const a = box(groups[i])
      const b = box(groups[j])
      if (a.left >= b.right || b.left >= a.right || a.top >= b.bottom || b.top >= a.bottom) continue
      const [merged] = groups.splice(j, 1)
      groups[i].sx += merged.sx
      groups[i].sy += merged.sy
      groups[i].members = [...groups[i].members, ...merged.members].sort((m, n) => m - n)
      // The pin moved and may have grown: it is compared with every other one again.
      i = -1
      break
    }
  }
  return groups
}

/**
 * One pin per grid cell of `cell` px that has photos in or near the viewport, at the mean position of its photos;
 * pins that would overlap become one. `photos` are newest first, so the first photo of a pin is its newest. At most
 * `maxPins` pins, the biggest clusters first.
 */
export function clusterPins(photos: readonly Placed[], view: MapView, size: Size, cell: number, maxPins: number): Pin[] {
  const margin = cell
  const cells = new Map<string, Group>()
  for (const [i, photo] of photos.entries()) {
    const { x, y } = toScreen(photo, view, size)
    if (x < -margin || y < -margin || x > size.w + margin || y > size.h + margin) continue
    const key = `${Math.floor(x / cell)}:${Math.floor(y / cell)}`
    const entry = cells.get(key)
    if (entry) {
      entry.sx += x
      entry.sy += y
      entry.members.push(i)
    } else cells.set(key, { sx: x, sy: y, members: [i] })
  }
  return mergeOverlapping([...cells.values()])
    .sort((a, b) => b.members.length - a.members.length)
    .slice(0, maxPins)
    .map((g) => ({ key: photos[g.members[0]].id, x: g.sx / g.members.length, y: g.sy / g.members.length, photos: g.members.map((i) => photos[i]) }))
}
