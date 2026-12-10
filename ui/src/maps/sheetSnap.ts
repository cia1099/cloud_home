// Where the phone's photo sheet can rest (design/photos-map-spec.md section 13.7).
export type Snap = 0 | 1 | 2
const COLLAPSED = 112
const COLLAPSED_SELECTING = 204
const HALF = 0.52
/** A flick faster than this many px per ms goes to the next snap in its direction. */
const FLICK = 0.5

/** The height of the sheet at a snap, in a content area of `total` px. */
export const snapHeight = (snap: Snap, total: number, selecting: boolean): number => (snap === 0 ? (selecting ? COLLAPSED_SELECTING : COLLAPSED) : snap === 1 ? Math.round(total * HALF) : total)

/** The snap a release at `height` goes to: the nearest one, or with a flick (`velocity` is the finger's, px per ms, negative is up) the next one in its direction. */
export function nearestSnap(height: number, velocity: number, total: number, selecting: boolean): Snap {
  const heights = [0, 1, 2].map((s) => snapHeight(s as Snap, total, selecting))
  if (velocity < -FLICK) {
    const up = heights.findIndex((h) => h > height + 1)
    return (up < 0 ? 2 : up) as Snap
  }
  if (velocity > FLICK) {
    const down = heights.findLastIndex((h) => h < height - 1)
    return (down < 0 ? 0 : down) as Snap
  }
  return heights.reduce((best, h, i) => (Math.abs(h - height) < Math.abs(heights[best] - height) ? i : best), 0) as Snap
}
