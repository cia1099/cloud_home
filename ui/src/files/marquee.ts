/** Geometry and selection rules of the marquee (R-098). All coordinates are scroll-content coordinates of the file area. */

/** The pointer must travel this far from the press point before a marquee starts; a shorter press is a click (R-086). */
export const MARQUEE_SLOP = 4
/** Auto-scroll: width of the edge zone (mouse; a finger gets `TOUCH_EDGE`), and the top speed in px per frame, reached one zone width beyond the edge. */
const EDGE_ZONE = 48
export const TOUCH_EDGE = 56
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

/** The list: rows of `rowHeight` starting `top` px down (below the sticky header). A row is touched by its full width: only the vertical extent counts. */
export function rowsIn(box: Box, top: number, rowHeight: number, count: number): number[] {
  const first = Math.max(0, Math.floor((box.top - top) / rowHeight))
  const last = Math.min(count - 1, Math.floor((box.bottom - top) / rowHeight))
  const hits: number[] = []
  for (let index = first; index <= last; index++) hits.push(index)
  return hits
}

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

/** A touch slide: the reading-order range between the held item (`anchor`) and the one under the finger (`at`) is added to the selection held at press, or removed from it when the held item was already selected. */
export function slideSelection(base: ReadonlySet<string>, order: readonly string[], anchor: number, at: number, remove: boolean): Set<string> {
  const next = new Set(base)
  for (const id of order.slice(Math.min(anchor, at), Math.max(anchor, at) + 1)) {
    if (remove) next.delete(id)
    else next.add(id)
  }
  return next
}

export function sameSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false
  for (const id of a) if (!b.has(id)) return false
  return true
}

/** Scroll step in px per frame for a pointer at `y` (negative = up): 0 outside the edge zones, then a linear ramp to the top speed one zone width beyond the edge. */
export function edgeSpeed(y: number, viewTop: number, viewBottom: number, edge = EDGE_ZONE): number {
  const zone = Math.min(edge, (viewBottom - viewTop) * 0.2)
  const up = viewTop + zone - y
  const down = y - (viewBottom - zone)
  const depth = up > 0 ? up : down > 0 ? down : 0
  if (depth === 0) return 0
  const step = Math.max(1, Math.round(MAX_SPEED * Math.min(1, depth / (zone + edge))))
  return up > 0 ? -step : step
}
