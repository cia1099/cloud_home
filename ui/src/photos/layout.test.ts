import { describe, expect, it } from 'vitest'
import { boxOf } from '../files/marquee'
import { anchorAt, aspectOf, breakpointOf, buildLayout, fitBox, groupAt, justify, moveFocus, rowWindow, scrollForAnchor, thumbnailSize, tilesTouching, ZOOM_SPECS, type GroupInput } from './layout'

const photos = (n: number, aspect = 1.5, prefix = 'p') => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}`, aspect }))

describe('justify', () => {
  it('fills every complete row to the exact width', () => {
    const rows = justify(Array.from({ length: 40 }, (_, i) => 0.6 + (i % 7) * 0.3), 1000, 200, 4)
    for (const row of rows.slice(0, -1)) {
      const last = row.tiles[row.tiles.length - 1]
      expect(last.x + last.w).toBe(1000)
      for (let i = 1; i < row.tiles.length; i++) expect(row.tiles[i].x - (row.tiles[i - 1].x + row.tiles[i - 1].w)).toBeGreaterThanOrEqual(3)
      expect(row.height).toBeLessThanOrEqual(200)
    }
  })

  it('keeps aspect ratios within rounding', () => {
    const aspects = [1.5, 0.75, 2, 1, 1.33, 0.5, 1.78]
    for (const row of justify(aspects, 900, 180, 4)) {
      for (const tile of row.tiles) expect(Math.abs(tile.w / row.height - aspects[tile.index])).toBeLessThan(0.05 * aspects[tile.index] + 0.02)
    }
  })

  it('leaves a short last row at the target height, left aligned', () => {
    const rows = justify([1.5, 1.5], 1000, 200, 4)
    expect(rows).toHaveLength(1)
    expect(rows[0].height).toBe(200)
    expect(rows[0].tiles[0].x).toBe(0)
    expect(rows[0].tiles[1].x + rows[0].tiles[1].w).toBe(604)
  })

  it('stretches a last row that is nearly full', () => {
    const rows = justify([1.5, 1.5, 1.5], 900, 200, 4)
    // 3 * 300 + 8 = 908 >= 900: complete, so it shrinks to fit
    expect(rows).toHaveLength(1)
    expect(rows[0].tiles[2].x + rows[0].tiles[2].w).toBe(900)
    expect(rows[0].height).toBeLessThan(200)
    const nearly = justify([1.5, 1.5, 1.3], 800, 200, 4)
    expect(nearly).toHaveLength(1)
    expect(nearly[0].tiles[2].x + nearly[0].tiles[2].w).toBe(800)
  })

  it('puts a lone photo that is wider than the row in its own row at most as tall as the target', () => {
    const rows = justify([6, 1.5], 600, 200, 4)
    expect(rows[0].tiles).toHaveLength(1)
    expect(rows[0].height).toBeLessThanOrEqual(200)
    expect(rows[0].tiles[0].w).toBe(600)
  })

  it('returns no rows for no photos', () => {
    expect(justify([], 500, 100, 2)).toEqual([])
  })
})

describe('aspectOf', () => {
  it('uses a square for unknown sizes and clamps extremes', () => {
    expect(aspectOf(null, null)).toBe(1)
    expect(aspectOf(4000, 3000)).toBeCloseTo(4 / 3)
    expect(aspectOf(100000, 10)).toBe(6)
    expect(aspectOf(10, 100000)).toBe(0.2)
  })
})

const spec = ZOOM_SPECS.days.desktop

function sample(): GroupInput[] {
  return [
    { key: '2026-11-28', date: '2026-11-28', count: 12, photos: photos(12, 1.5, 'a') },
    { key: '2026-11-27', date: '2026-11-27', count: 400, photos: null },
    { key: '2026-11-26', date: '2026-11-26', count: 5, photos: photos(5, 0.8, 'c') },
  ]
}

describe('buildLayout', () => {
  const layout = buildLayout(sample(), { width: 1000, spec, bottom: 28 })

  it('stacks headers, rows and gaps top to bottom', () => {
    expect(layout.groups[0].y).toBe(0)
    expect(layout.rows[0].y).toBe(spec.header)
    const g0 = layout.groups[0]
    expect(layout.groups[1].y).toBe(g0.y + g0.h + spec.groupGap)
    for (let i = 1; i < layout.rows.length; i++) expect(layout.rows[i].y).toBeGreaterThanOrEqual(layout.rows[i - 1].y + layout.rows[i - 1].h)
    const last = layout.rows[layout.rows.length - 1]
    expect(layout.height).toBe(last.y + last.h + spec.gap + spec.groupGap + 28)
  })

  it('sizes a group that is not loaded from its count with placeholder rows', () => {
    const g = layout.groups[1]
    expect(g.loaded).toBe(false)
    const rows = layout.rows.slice(g.firstRow, g.endRow)
    expect(rows.every((r) => r.tiles === null && r.h === spec.target)).toBe(true)
    expect(rows.reduce((n, r) => n + r.placeholders, 0)).toBe(400)
  })

  it('indexes loaded photos by row', () => {
    expect(layout.rowOf.get('a0')).toBe(0)
    expect(layout.rowOf.has('b0')).toBe(false)
    expect(layout.rowOf.get('c4')).toBeDefined()
  })

  it('finds rows and groups by position', () => {
    const win = rowWindow(layout, 0, 600)
    expect(win.first).toBe(0)
    expect(layout.rows[win.end - 1].y).toBeLessThanOrEqual(600)
    expect(layout.rows[win.end]?.y ?? Infinity).toBeGreaterThan(600)
    expect(groupAt(layout, 0)).toBe(0)
    expect(groupAt(layout, layout.groups[1].y + 1)).toBe(1)
    expect(groupAt(layout, layout.height)).toBe(2)
  })

  it('hit-tests a rectangle against photos, also on rows that are far down; headers and placeholder rows hold none', () => {
    const first = layout.rows[0]
    const tile = first.tiles![1]
    const pad = 20
    const point = { x: pad + tile.x + tile.w / 2, y: first.y + first.h / 2 }
    expect(tilesTouching(layout, pad, boxOf(point, point))).toEqual([tile.id])
    expect(tilesTouching(layout, pad, boxOf({ x: 0, y: 0 }, { x: 5, y: spec.header - 1 }))).toEqual([]) // the header
    expect(tilesTouching(layout, pad, boxOf({ x: pad + 1, y: layout.groups[1].y }, { x: 900, y: layout.groups[2].y - 1 }))).toEqual([]) // an unloaded day
    const everything = tilesTouching(layout, pad, boxOf({ x: 0, y: 0 }, { x: 5000, y: layout.height }))
    expect(everything).toHaveLength(12 + 5)
    expect(everything[0]).toBe('a0')
    expect(everything.at(-1)).toBe('c4')
  })

  it('does not crash on an empty stream', () => {
    const empty = buildLayout([], { width: 800, spec, bottom: 28 })
    expect(empty.rows).toEqual([])
    expect(rowWindow(empty, 0, 500)).toEqual({ first: 0, end: 0 })
    expect(anchorAt(empty, 0)).toBeNull()
  })
})

describe('scroll anchor', () => {
  it('keeps the first visible photo at the same offset when the layout changes', () => {
    const before = buildLayout(sample(), { width: 1000, spec, bottom: 28 })
    const top = before.rows[before.groups[2].firstRow].y + 30
    const anchor = anchorAt(before, top)
    expect(anchor).toMatchObject({ kind: 'photo', id: 'c0', offset: 30 })
    // the 400 photos above get loaded and become real rows: everything below moves
    const loaded: GroupInput[] = sample().map((g) => (g.photos ? g : { ...g, photos: photos(400, 1.5, 'b') }))
    const after = buildLayout(loaded, { width: 1000, spec, bottom: 28 })
    const next = scrollForAnchor(after, anchor!)
    expect(next).not.toBe(top)
    expect(next).toBe(after.rows[after.rowOf.get('c0')!].y + 30)
  })

  it('anchors to the group while the position is over placeholders', () => {
    const layout = buildLayout(sample(), { width: 1000, spec, bottom: 28 })
    const anchor = anchorAt(layout, layout.groups[1].y + 100)
    expect(anchor).toEqual({ kind: 'group', key: '2026-11-27', offset: 100 })
    expect(scrollForAnchor(layout, anchor!)).toBe(layout.groups[1].y + 100)
  })

  it('falls back to the group that covers the photo when it is not in the new layout, and to null when nothing does', () => {
    const layout = buildLayout(sample(), { width: 1000, spec, bottom: 28 })
    expect(scrollForAnchor(layout, { kind: 'photo', id: 'zzz', groupKey: '2026-11', offset: 40 })).toBe(layout.groups[0].y)
    expect(scrollForAnchor(layout, { kind: 'photo', id: 'zzz', groupKey: '2019', offset: 0 })).toBeNull()
  })
})

describe('moveFocus', () => {
  const layout = buildLayout(sample(), { width: 1000, spec, bottom: 28 })
  const row0 = layout.rows[0].tiles!.map((t) => t.id)
  const row1 = layout.rows[1].tiles!.map((t) => t.id)

  it('moves along the reading order and wraps to the next row', () => {
    expect(moveFocus(layout, row0[0], 'right', 800)).toBe(row0[1])
    expect(moveFocus(layout, row0[row0.length - 1], 'right', 800)).toBe(row1[0])
    expect(moveFocus(layout, row1[0], 'left', 800)).toBe(row0[row0.length - 1])
    expect(moveFocus(layout, 'a0', 'left', 800)).toBeNull()
  })

  it('moves up and down to the tile with the nearest centre', () => {
    expect(moveFocus(layout, row0[1], 'down', 800)).toBe(row1[1])
    expect(moveFocus(layout, row1[1], 'up', 800)).toBe(row0[1])
    expect(moveFocus(layout, row0[0], 'up', 800)).toBeNull()
  })

  it('stops at placeholder rows and jumps to the ends', () => {
    const last = layout.rows[layout.groups[0].endRow - 1].tiles!
    expect(moveFocus(layout, last[0].id, 'down', 800)).toBeNull()
    expect(moveFocus(layout, 'a5', 'home', 800)).toBe('a0')
    expect(moveFocus(layout, 'a0', 'end', 800)).toMatch(/^a|^c/)
  })

  it('pages by a viewport and lands on a loaded photo', () => {
    const target = moveFocus(layout, 'a0', 'pagedown', 300)
    expect(target).not.toBeNull()
    expect(layout.rowOf.has(target!)).toBe(true)
  })
})

describe('sizes', () => {
  it('picks the thumbnail size from the row height and screen density', () => {
    expect(thumbnailSize(72, 1)).toBe(256)
    expect(thumbnailSize(128, 1)).toBe(256)
    expect(thumbnailSize(208, 1)).toBe(512)
    expect(thumbnailSize(208, 2)).toBe(1024)
    expect(thumbnailSize(300, 3)).toBe(2048)
  })

  it('maps viewport widths to the three layouts', () => {
    expect([breakpointOf(390), breakpointOf(699), breakpointOf(700), breakpointOf(1099), breakpointOf(1100)]).toEqual(['phone', 'phone', 'tablet', 'tablet', 'desktop'])
  })

  it('fits a photo into a box without upscaling', () => {
    expect(fitBox(4000, 3000, 1000, 1000, 2048)).toEqual({ w: 1000, h: 750 })
    expect(fitBox(400, 300, 1000, 1000, 2048)).toEqual({ w: 400, h: 300 })
    expect(fitBox(8000, 4000, 5000, 5000, 2048)).toEqual({ w: 2048, h: 1024 })
  })
})
