// Justified-row layout of the photo stream (design/photos-spec.md section 3). Pure functions: the
// gallery computes everything from the width/height the API returns, so no image has to load first.
import type { Box } from '../files/marquee'

export type Zoom = 'days' | 'months' | 'years'
export type Breakpoint = 'phone' | 'tablet' | 'desktop'

export const ZOOMS: readonly Zoom[] = ['days', 'months', 'years']

export interface ZoomSpec {
  /** Target row height in px. */
  target: number
  gap: number
  radius: number
  header: number
  /** Space after a group. */
  groupGap: number
}

const spec = (target: number, gap: number, radius: number, header: number, groupGap: number): ZoomSpec => ({ target, gap, radius, header, groupGap })

export const ZOOM_SPECS: Record<Zoom, Record<Breakpoint, ZoomSpec>> = {
  days: { desktop: spec(208, 4, 4, 48, 18), tablet: spec(176, 4, 4, 48, 18), phone: spec(120, 2, 4, 44, 18) },
  months: { desktop: spec(128, 2, 2, 44, 8), tablet: spec(112, 2, 2, 44, 8), phone: spec(80, 2, 2, 40, 8) },
  years: { desktop: spec(72, 1, 0, 44, 8), tablet: spec(64, 1, 0, 44, 8), phone: spec(48, 1, 0, 40, 8) },
}

/** Page padding around the tiles: room on the end side for the scrubber (none on a phone, where it overlays the photos). */
export const PADDING: Record<Breakpoint, { start: number; end: number; bottom: number }> = {
  desktop: { start: 20, end: 48, bottom: 28 },
  tablet: { start: 16, end: 44, bottom: 28 },
  phone: { start: 0, end: 0, bottom: 150 },
}

export function breakpointOf(viewportWidth: number): Breakpoint {
  return viewportWidth < 700 ? 'phone' : viewportWidth < 1100 ? 'tablet' : 'desktop'
}

/** Anything wider than a row or narrower than a sliver would break the rows; clamp the aspect ratio. */
const MIN_ASPECT = 0.2
const MAX_ASPECT = 6
/** A photo whose size is unknown (HEIC) gets a square box. */
const UNKNOWN_ASPECT = 1
/** The last row of a group is only stretched to the full width when that keeps it within this factor of the target height. */
const LAST_ROW_STRETCH = 1.35
/** Average aspect ratio assumed for photos that are not loaded yet. */
const ESTIMATE_ASPECT = 1.5

export function aspectOf(width: number | null, height: number | null): number {
  if (!width || !height) return UNKNOWN_ASPECT
  return Math.min(MAX_ASPECT, Math.max(MIN_ASPECT, width / height))
}

export interface Tile {
  /** Index into the group's photo list. */
  index: number
  x: number
  w: number
}

export interface JustifiedRow {
  start: number
  height: number
  tiles: Tile[]
}

/** Splits aspect ratios into rows that fill `width` exactly; the last row stays at the target height when stretching it would make it too tall. */
export function justify(aspects: readonly number[], width: number, target: number, gap: number): JustifiedRow[] {
  const rows: JustifiedRow[] = []
  let start = 0
  while (start < aspects.length) {
    let end = start
    let sum = 0
    while (end < aspects.length) {
      sum += aspects[end]
      end += 1
      if (sum * target + gap * (end - start - 1) >= width) break
    }
    const count = end - start
    const free = width - gap * (count - 1)
    const full = sum * target + gap * (count - 1) >= width
    const stretched = free / sum
    const justified = full || stretched <= LAST_ROW_STRETCH * target
    const height = Math.max(1, Math.round(justified ? stretched : target))
    const tiles: Tile[] = []
    let cursor = 0
    for (let i = start; i < end; i++) {
      const x = Math.round(cursor)
      const right = justified && i === end - 1 ? width : Math.round(cursor + aspects[i] * (justified ? stretched : target))
      tiles.push({ index: i, x, w: Math.max(1, right - x) })
      cursor += aspects[i] * (justified ? stretched : target) + gap
    }
    rows.push({ start, height, tiles })
    start = end
  }
  return rows
}

export interface LayoutPhoto {
  id: string
  aspect: number
}

export interface GroupInput {
  key: string
  /** First (newest) day of the group, `YYYY-MM-DD`: used to label scrubber marks. */
  date: string
  count: number
  /** The photos in display order, or null while they are not loaded (the group is laid out from its count). */
  photos: readonly LayoutPhoto[] | null
}

export interface LaidRow {
  y: number
  h: number
  group: number
  /** The tiles of a loaded row; null for a row of loading placeholders. */
  tiles: readonly (Tile & { id: string })[] | null
  /** Number of placeholder tiles when `tiles` is null. */
  placeholders: number
}

export interface LaidGroup {
  key: string
  date: string
  y: number
  /** Header plus rows (without the gap after it). */
  h: number
  firstRow: number
  endRow: number
  loaded: boolean
}

export interface Layout {
  groups: LaidGroup[]
  rows: LaidRow[]
  height: number
  /** Photo id to its row index, for focus movement and scroll anchoring. */
  rowOf: ReadonlyMap<string, number>
}

export interface LayoutOptions {
  width: number
  spec: ZoomSpec
  bottom: number
}

export function buildLayout(groups: readonly GroupInput[], { width, spec: s, bottom }: LayoutOptions): Layout {
  const laidGroups: LaidGroup[] = []
  const rows: LaidRow[] = []
  const rowOf = new Map<string, number>()
  let y = 0
  groups.forEach((group, g) => {
    const top = y
    const firstRow = rows.length
    y += s.header
    if (group.photos) {
      const { photos } = group
      for (const row of justify(photos.map((p) => p.aspect), width, s.target, s.gap)) {
        const tiles = row.tiles.map((tile) => ({ ...tile, id: photos[tile.index].id }))
        for (const tile of tiles) rowOf.set(tile.id, rows.length)
        rows.push({ y, h: row.height, group: g, tiles, placeholders: 0 })
        y += row.height + s.gap
      }
    } else {
      const perRow = Math.max(1, Math.floor((width + s.gap) / (ESTIMATE_ASPECT * s.target + s.gap)))
      for (let left = group.count; left > 0; left -= perRow) {
        rows.push({ y, h: s.target, group: g, tiles: null, placeholders: Math.min(perRow, left) })
        y += s.target + s.gap
      }
    }
    laidGroups.push({ key: group.key, date: group.date, y: top, h: y - top, firstRow, endRow: rows.length, loaded: group.photos !== null })
    y += s.groupGap
  })
  return { groups: laidGroups, rows, height: y + bottom, rowOf }
}

/** Index of the last element whose `start` is <= `value` (or -1 when all are greater); `starts` is ascending. */
function lastAtOrBefore<T>(items: readonly T[], value: number, start: (item: T) => number): number {
  let lo = 0
  let hi = items.length - 1
  let found = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (start(items[mid]) <= value) {
      found = mid
      lo = mid + 1
    } else hi = mid - 1
  }
  return found
}

/** The rows that intersect `[top, bottom]`, as a half-open index range. */
export function rowWindow(layout: Layout, top: number, bottom: number): { first: number; end: number } {
  const first = Math.max(0, lastAtOrBefore(layout.rows, top, (row) => row.y))
  let end = lastAtOrBefore(layout.rows, bottom, (row) => row.y) + 1
  if (end < first) end = first
  return { first, end }
}

/** The ids of the photos a rectangle of scroll-content coordinates touches, in reading order; `offset` is the page padding before the tiles. Rows of placeholders and group headers hold none. */
export function tilesTouching(layout: Layout, offset: number, box: Box): string[] {
  const { first, end } = rowWindow(layout, box.top, box.bottom)
  const hits: string[] = []
  for (let r = first; r < end; r++) {
    const row = layout.rows[r]
    if (!row.tiles || row.y + row.h < box.top || row.y > box.bottom) continue
    for (const tile of row.tiles) if (offset + tile.x <= box.right && offset + tile.x + tile.w >= box.left) hits.push(tile.id)
  }
  return hits
}

/** The group that contains the line `y` (the last group that starts at or above it); 0 for an empty layout, so check `groups[i]`. */
export function groupAt(layout: Layout, y: number): number {
  return Math.max(0, lastAtOrBefore(layout.groups, y, (group) => group.y))
}

/** What stays still while the layout changes: the first visible photo (or, while it is only a placeholder, its group) and the offset from the top edge. */
export type Anchor = { kind: 'photo'; id: string; groupKey: string; offset: number } | { kind: 'group'; key: string; offset: number }

export function anchorAt(layout: Layout, scrollTop: number): Anchor | null {
  const index = lastAtOrBefore(layout.rows, scrollTop, (row) => row.y)
  const row = layout.rows[Math.max(0, index)]
  if (row?.tiles && row.tiles.length > 0 && row.y + row.h > scrollTop) return { kind: 'photo', id: row.tiles[0].id, groupKey: layout.groups[row.group].key, offset: scrollTop - row.y }
  const group = layout.groups[groupAt(layout, scrollTop)]
  return group ? { kind: 'group', key: group.key, offset: scrollTop - group.y } : null
}

/**
 * The scroll position that puts the anchor at the same offset in `layout`. When the photo is not
 * in the new layout (another zoom level, or not loaded there) the start of the group that covers
 * its day is used: group keys are prefixes of each other (`2026`, `2026-11`, `2026-11-24`).
 */
export function scrollForAnchor(layout: Layout, anchor: Anchor): number | null {
  if (anchor.kind === 'photo') {
    const row = layout.rows[layout.rowOf.get(anchor.id) ?? -1]
    if (row) return Math.max(0, row.y + anchor.offset)
  }
  const key = anchor.kind === 'photo' ? anchor.groupKey : anchor.key
  const group = layout.groups.find((g) => g.key === key) ?? layout.groups.find((g) => g.key.startsWith(key) || key.startsWith(g.key))
  if (!group) return null
  return Math.max(0, group.y + (anchor.kind === 'group' && group.key === key ? anchor.offset : 0))
}

export type Move = 'left' | 'right' | 'up' | 'down' | 'home' | 'end' | 'pageup' | 'pagedown'

const hasTiles = (row: LaidRow | undefined): row is LaidRow & { tiles: NonNullable<LaidRow['tiles']> } => !!row?.tiles && row.tiles.length > 0

/** Where keyboard focus goes from photo `id`: left and right follow the reading order, up and down pick the tile with the nearest centre in the next row, pages move by a viewport. Null when there is nowhere to go. */
export function moveFocus(layout: Layout, id: string, move: Move, viewport: number): string | null {
  const r = layout.rowOf.get(id)
  const row = r === undefined ? undefined : layout.rows[r]
  if (r === undefined || !hasTiles(row)) return null
  const at = row.tiles.findIndex((tile) => tile.id === id)
  const edge = (index: number, first: boolean) => {
    const target = layout.rows[index]
    return hasTiles(target) ? target.tiles[first ? 0 : target.tiles.length - 1].id : null
  }
  const nearest = (index: number) => {
    const target = layout.rows[index]
    if (!hasTiles(target)) return null
    const centre = row.tiles[at].x + row.tiles[at].w / 2
    return target.tiles.reduce((best, tile) => (Math.abs(tile.x + tile.w / 2 - centre) < Math.abs(best.x + best.w / 2 - centre) ? tile : best)).id
  }
  switch (move) {
    case 'left':
      return at > 0 ? row.tiles[at - 1].id : edge(r - 1, false)
    case 'right':
      return at < row.tiles.length - 1 ? row.tiles[at + 1].id : edge(r + 1, true)
    case 'up':
      return nearest(r - 1)
    case 'down':
      return nearest(r + 1)
    case 'home':
      return edge(0, true)
    case 'end':
      return edge(layout.rows.length - 1, false)
    case 'pageup':
    case 'pagedown': {
      const y = row.y + (move === 'pageup' ? -viewport : viewport)
      let index = Math.min(layout.rows.length - 1, Math.max(0, rowWindow(layout, y, y).first))
      // placeholder rows have no tiles to focus: settle on the nearest loaded row towards where we came from
      const step = move === 'pageup' ? 1 : -1
      while (index !== r && !hasTiles(layout.rows[index])) index += step
      return nearest(index)
    }
  }
}

/** Thumbnail long edge to request for a row of this height (design section 3): one size up on high-density screens. */
export function thumbnailSize(rowHeight: number, pixelRatio: number): 256 | 512 | 1024 | 2048 {
  const sizes = [256, 512, 1024, 2048] as const
  const base = rowHeight <= 128 ? 0 : rowHeight <= 256 ? 1 : 2
  return sizes[Math.min(sizes.length - 1, base + (pixelRatio >= 2 ? 1 : 0))]
}

/** Largest box with the photo's aspect ratio inside `maxW` x `maxH`, never bigger than the photo's own size capped at `longEdge` px. */
export function fitBox(width: number, height: number, maxW: number, maxH: number, longEdge: number): { w: number; h: number } {
  const scale = Math.min(1, maxW / width, maxH / height, longEdge / Math.max(width, height))
  return { w: Math.max(1, Math.floor(width * scale)), h: Math.max(1, Math.floor(height * scale)) }
}
