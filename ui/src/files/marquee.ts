/** Geometry and selection rules of the marquee (R-098). All coordinates are scroll-content coordinates of the file area. */

/** The pointer must travel this far from the press point before a marquee starts; a shorter press is a click (R-086). */
export const MARQUEE_SLOP = 4
/** Auto-scroll: width of the edge zone, how far beyond the edge the speed keeps growing, and the top speed in px per frame. */
const EDGE_ZONE = 48
const EDGE_BEYOND = 48
const MAX_SPEED = 20

export interface Point {
  x: number
  y: number
}

export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

/** The icon grid: `columns` equal tiles between `padding` and `gap`, rows of `rowHeight` starting `top` px down, each tile `tileHeight` tall. */
export interface GridLayout {
  columns: number
  width: number
  padding: number
  gap: number
  top: number
  rowHeight: number
  tileHeight: number
  /** Height of the whole grid; the rectangle never extends past it. */
  height: number
}

export const boxOf = (a: Point, b: Point): Box => ({ left: Math.min(a.x, b.x), top: Math.min(a.y, b.y), right: Math.max(a.x, b.x), bottom: Math.max(a.y, b.y) })

export const clampPoint = (point: Point, layout: Pick<GridLayout, 'width' | 'height'>): Point => ({
  x: Math.min(Math.max(point.x, 0), layout.width),
  y: Math.min(Math.max(point.y, 0), layout.height),
})

/** Indexes of the tiles whose box (thumbnail and name together) the rectangle touches. */
export function tilesIn(box: Box, layout: GridLayout, count: number): number[] {
  const { columns, padding, gap, top, rowHeight, tileHeight } = layout
  const tileWidth = (layout.width - padding * 2 - gap * (columns - 1)) / columns
  const cols: number[] = []
  for (let c = 0; c < columns; c++) {
    const left = padding + c * (tileWidth + gap)
    if (left <= box.right && left + tileWidth >= box.left) cols.push(c)
  }
  const firstRow = Math.max(0, Math.ceil((box.top - top - tileHeight) / rowHeight))
  const lastRow = Math.floor((box.bottom - top) / rowHeight)
  const hits: number[] = []
  for (let r = firstRow; r <= lastRow; r++) {
    for (const c of cols) {
      const index = r * columns + c
      if (index < count) hits.push(index)
    }
  }
  return hits
}

/** Without a modifier the rectangle is the selection; with one it toggles against the selection held at press. */
export function applyMarquee(base: ReadonlySet<string>, hits: readonly string[], toggle: boolean): Set<string> {
  if (!toggle) return new Set(hits)
  const next = new Set(base)
  for (const id of hits) if (!next.delete(id)) next.add(id)
  return next
}

export function sameSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false
  for (const id of a) if (!b.has(id)) return false
  return true
}

/** Scroll step in px per frame for a pointer at `y` (negative = up): 0 outside the edge zones, then a linear ramp to the top speed 48 px beyond the edge. */
export function edgeSpeed(y: number, viewTop: number, viewBottom: number): number {
  const zone = Math.min(EDGE_ZONE, (viewBottom - viewTop) * 0.2)
  const up = viewTop + zone - y
  const down = y - (viewBottom - zone)
  const depth = up > 0 ? up : down > 0 ? down : 0
  if (depth === 0) return 0
  const step = Math.max(1, Math.round(MAX_SPEED * Math.min(1, depth / (zone + EDGE_BEYOND))))
  return up > 0 ? -step : step
}
