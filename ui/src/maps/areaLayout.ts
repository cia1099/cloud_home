// The geometry of the grid next to the map (design/photos-map-spec.md section 13.2): square tiles under day headers, newest first.
import type { Box } from '../files/marquee'

export interface AreaEntry {
  id: string
  /** `YYYY-MM-DD`, UTC: the day section the photo is in. */
  day: string
}

export interface AreaOptions {
  /** Tiles are at least this wide; ignored when `columns` is set. */
  minTile: number
  /** Always this many columns (the phone: 3). */
  columns?: number
  gap: number
  header: number
}

export type AreaRow =
  | { kind: 'header'; y: number; h: number; day: string; count: number; ids: readonly string[] }
  | { kind: 'tiles'; y: number; h: number; ids: readonly string[] }

export interface AreaLayout {
  rows: readonly AreaRow[]
  height: number
  columns: number
  tile: number
  gap: number
}

export function buildAreaLayout(entries: readonly AreaEntry[], width: number, { minTile, columns: fixed, gap, header }: AreaOptions): AreaLayout {
  const columns = fixed ?? Math.max(1, Math.floor((width - gap) / (minTile + gap)))
  const tile = Math.max(1, (width - gap * (columns + 1)) / columns)
  const rows: AreaRow[] = []
  let y = 0
  for (let at = 0; at < entries.length; ) {
    const day = entries[at].day
    let end = at
    while (end < entries.length && entries[end].day === day) end += 1
    rows.push({ kind: 'header', y, h: header, day, count: end - at, ids: entries.slice(at, end).map((e) => e.id) })
    y += header
    for (let i = at; i < end; i += columns) {
      rows.push({ kind: 'tiles', y, h: tile + gap, ids: entries.slice(i, Math.min(end, i + columns)).map((e) => e.id) })
      y += tile + gap
    }
    at = end
  }
  return { rows, height: y + gap, columns, tile, gap }
}

/** The rows that touch the vertical range [top, bottom], as `[first, end)` indexes. */
export function rowWindow(layout: AreaLayout, top: number, bottom: number): { first: number; end: number } {
  const { rows } = layout
  let lo = 0
  let hi = rows.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (rows[mid].y + rows[mid].h <= top) lo = mid + 1
    else hi = mid
  }
  let end = lo
  while (end < rows.length && rows[end].y < bottom) end += 1
  return { first: lo, end }
}

/** Where a tile is, in scroll-content coordinates; null when the photo is not in the grid. */
export function locate(layout: AreaLayout, id: string): { x: number; y: number; row: number; col: number } | null {
  for (let r = 0; r < layout.rows.length; r++) {
    const row = layout.rows[r]
    if (row.kind !== 'tiles') continue
    const col = row.ids.indexOf(id)
    if (col >= 0) return { x: layout.gap + col * (layout.tile + layout.gap), y: row.y, row: r, col }
  }
  return null
}

/** The ids of the tiles a rectangle of scroll-content coordinates touches. */
export function tilesTouching(layout: AreaLayout, box: Box): string[] {
  const { first, end } = rowWindow(layout, box.top, box.bottom)
  const hits: string[] = []
  for (let r = first; r < end; r++) {
    const row = layout.rows[r]
    if (row.kind !== 'tiles' || box.top > row.y + layout.tile || box.bottom < row.y) continue
    row.ids.forEach((id, col) => {
      const left = layout.gap + col * (layout.tile + layout.gap)
      if (left <= box.right && left + layout.tile >= box.left) hits.push(id)
    })
  }
  return hits
}

/** The id one step from `id`: left and right by one in reading order, up and down by a row (the next row of tiles, same column or its last), Home and End to the ends. */
export function stepFrom(layout: AreaLayout, order: readonly string[], id: string, key: string): string | null {
  const at = order.indexOf(id)
  if (at < 0) return order[0] ?? null
  if (key === 'ArrowLeft') return order[Math.max(0, at - 1)]
  if (key === 'ArrowRight') return order[Math.min(order.length - 1, at + 1)]
  if (key === 'Home') return order[0]
  if (key === 'End') return order[order.length - 1]
  const here = locate(layout, id)
  if (!here || (key !== 'ArrowUp' && key !== 'ArrowDown')) return id
  const step = key === 'ArrowUp' ? -1 : 1
  for (let r = here.row + step; r >= 0 && r < layout.rows.length; r += step) {
    const row = layout.rows[r]
    if (row.kind === 'tiles') return row.ids[Math.min(here.col, row.ids.length - 1)]
  }
  return id
}
