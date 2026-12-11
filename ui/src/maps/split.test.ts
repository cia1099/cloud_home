import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchAreaPage, type Bounds, type Gps, type MapPoint } from '../api/photos'
import { toggleGroup } from '../photos/selection'
import { WORLD, inBounds, photosInArea, roadBounds } from './area'
import { buildAreaLayout, locate, rowWindow, stepFrom, tilesTouching, type AreaEntry } from './areaLayout'
import { MapController } from './controller'
import { firstOf, markPins, outsideCount, pinHolding } from './link'
import { heldArea, keyBelongsToSplit } from './sheetHold'
import { nearestSnap, snapHeight } from './sheetSnap'
import { clampGrid, gridLimit } from './splitWidth'
import { fakeProvider } from './testProvider'

const gps = (latitude: number, longitude: number, gcj: [number, number] | null = null): Gps => ({ latitude, longitude, gcj02_latitude: gcj?.[0] ?? null, gcj02_longitude: gcj?.[1] ?? null })
const point = (id: string, lat: number, lng: number, taken = '2026-01-01T10:00:00Z', gcj: [number, number] | null = null): MapPoint => ({ id, gps: gps(lat, lng, gcj), taken_at: taken })
const size = { w: 800, h: 600 }

// Two photos in Paris (newest first overall), one in Tokyo, one in Lisbon.
const library = [point('paris-new', 48.8566, 2.3522, '2026-03-02T10:00:00Z'), point('tokyo', 35.68, 139.69, '2026-02-01T10:00:00Z'), point('paris-old', 48.8567, 2.3523, '2026-01-05T10:00:00Z'), point('lisbon', 38.72, -9.14, '2025-12-01T10:00:00Z')]

function mapOf(points: readonly MapPoint[] = library) {
  const controller = new MapController(fakeProvider().provider, points, 80, null)
  controller.setSize(size)
  return controller
}

/** What the split view does after the map settles: the photos of the visible area, newest first. */
const areaOf = (controller: MapController, points: readonly MapPoint[] = library) => {
  const { bounds } = controller.getSnapshot()
  return bounds ? photosInArea(points, bounds).map((p) => p.id) : []
}

describe('the area of the map (WGS-84 bounds from the provider adapter)', () => {
  it('is the rectangle the map shows, in the order west, south, east, north, and is null until the map has a size', () => {
    const controller = new MapController(fakeProvider().provider, library, 80, null)
    expect(controller.getSnapshot().bounds).toBeNull()
    controller.setSize(size)
    controller.setView({ lat: 48.86, lng: 2.35, zoom: 12 })
    const b = controller.getSnapshot().bounds as Bounds
    expect(b.west).toBeLessThan(2.35)
    expect(b.east).toBeGreaterThan(2.35)
    expect(b.south).toBeLessThan(48.86)
    expect(b.north).toBeGreaterThan(48.86)
    expect(b.east - b.west).toBeCloseTo(size.w / (256 * 2 ** 12) * 360, 3)
  })

  it('crosses the antimeridian with west > east, and photos on both sides are inside', () => {
    const b = roadBounds({ lat: 0, lng: 179.9, zoom: 8 }, size)
    expect(b.west).toBeGreaterThan(b.east)
    expect(inBounds(b, 0, 179.5)).toBe(true)
    expect(inBounds(b, 0, -179.8)).toBe(true)
    expect(inBounds(b, 0, 0)).toBe(false)
    expect(inBounds(b, 40, 179.5)).toBe(false)
  })

  it('is the whole world when the map is wider than the world', () => {
    const b = roadBounds({ lat: 0, lng: 0, zoom: 1 }, { w: 2000, h: 600 })
    expect([b.west, b.east]).toEqual([-180, 180])
    expect(inBounds(b, 10, 170)).toBe(true)
  })

  it('converts GCJ-02 back to WGS-84 inside mainland China, so a photo at the edge is judged by where it really is', () => {
    // Beijing: the provider draws on GCJ-02 (about 0.0036 degrees east of WGS-84 here); the area is reported in WGS-84.
    const wgs = { lat: 39.9087, lng: 116.3975 }
    const road = { lat: 39.91, lng: 116.4036 }
    const view = { ...road, zoom: 17 }
    const b = roadBounds(view, size)
    expect((b.west + b.east) / 2).toBeCloseTo(wgs.lng, 3)
    expect((b.south + b.north) / 2).toBeCloseTo(wgs.lat, 3)
    expect(inBounds(b, wgs.lat, wgs.lng)).toBe(true)
    // The same view read as WGS-84 would put the point 0.006 degrees from the centre: still inside here, but a photo 0.0045 east of the GCJ-02 centre is not
    expect(inBounds(b, road.lat, road.lng + 0.0045)).toBe(false)
  })

  it('never converts Taipei', () => {
    const b = roadBounds({ lat: 25.033, lng: 121.5654, zoom: 15 }, size)
    expect((b.west + b.east) / 2).toBeCloseTo(121.5654, 6)
  })

  it('takes every point inside it, newest first, and the whole library at the world area', () => {
    expect(photosInArea(library, WORLD).map((p) => p.id)).toEqual(['paris-new', 'tokyo', 'paris-old', 'lisbon'])
    expect(photosInArea(library, { south: 48, west: 2, north: 49, east: 3 }).map((p) => p.id)).toEqual(['paris-new', 'paris-old'])
  })
})

describe('the grid follows the map', () => {
  it('shows every photo when all are fitted, and only Paris after zooming in on it', () => {
    const controller = mapOf()
    expect(areaOf(controller)).toEqual(['paris-new', 'tokyo', 'paris-old', 'lisbon'])
    controller.setView({ lat: 48.8566, lng: 2.3522, zoom: 12 })
    expect(areaOf(controller)).toEqual(['paris-new', 'paris-old'])
    controller.setView({ lat: 35.68, lng: 139.69, zoom: 12 })
    expect(areaOf(controller)).toEqual(['tokyo'])
  })

  it('follows a pan of the provider camera (the map settled), and shrinks with a smaller pane under a phone sheet', async () => {
    const { provider, handles } = fakeProvider()
    const controller = new MapController(provider, library, 80, null)
    controller.setSize(size)
    await controller.attach({} as HTMLElement, { theme: 'light', lang: 'en' })
    handles[0].view = { lat: 38.72, lng: -9.14, zoom: 12 }
    handles[0].settle()
    expect(areaOf(controller)).toEqual(['lisbon'])
    const before = controller.getSnapshot().bounds as Bounds
    controller.setSize({ w: 800, h: 200 })
    const after = controller.getSnapshot().bounds as Bounds
    expect(after.north - after.south).toBeLessThan(before.north - before.south)
  })

  it('keeps the last size (and so the last area) when the pane is hidden by the full sheet', () => {
    const controller = mapOf()
    controller.setView({ lat: 48.8566, lng: 2.3522, zoom: 12 })
    const bounds = controller.getSnapshot().bounds
    controller.setSize({ w: 800, h: 0 })
    expect(controller.getSnapshot().bounds).toEqual(bounds)
  })

  it('re-clusters when photos go away without moving the camera', () => {
    const controller = mapOf()
    controller.setView({ lat: 48.8566, lng: 2.3522, zoom: 12 })
    const view = controller.getSnapshot().view
    controller.setPoints(library.filter((p) => p.id !== 'paris-old'))
    expect(controller.getSnapshot().view).toEqual(view)
    expect(controller.getSnapshot().pins.flatMap((p) => p.photos.map((x) => x.id))).toEqual(['paris-new'])
  })
})

describe('a pin or cluster opens its photos in the grid', () => {
  it('scrolls to the newest photo of the pin that lies in the area, and rings the pin that holds most of the place after a zoom', () => {
    const controller = mapOf()
    controller.setView({ lat: 48.8566, lng: 2.3522, zoom: 8 })
    const area = areaOf(controller)
    const pin = controller.getSnapshot().pins.find((p) => p.photos.some((x) => x.id === 'paris-old'))
    expect(pin?.photos.map((p) => p.id)).toEqual(['paris-new', 'paris-old'])
    const ids = new Set(pin?.photos.map((p) => p.id))
    expect(firstOf(area, ids)).toBe('paris-new')

    // The place survives a zoom: the pin that now holds most of its photos has the open ring.
    controller.setView({ lat: 48.8566, lng: 2.3522, zoom: 18 })
    const pins = controller.getSnapshot().pins
    const marks = markPins(pins, new Set(), ids, new Set())
    const open = pins.filter((p) => marks.get(p.key)?.open)
    expect(open).toHaveLength(1)
    expect(pinHolding(pins, ids)).toBe(open[0])
  })

  it('has no scroll target when none of the photos is in the area', () => {
    expect(firstOf(['a', 'b'], new Set(['z']))).toBeNull()
  })
})

describe('grid selection lights the pins', () => {
  it('hot photos lift the pin that holds them, and selected photos count on it', () => {
    const controller = mapOf()
    controller.setView({ lat: 48.8566, lng: 2.3522, zoom: 8 })
    const pins = controller.getSnapshot().pins
    const paris = pins.find((p) => p.photos.some((x) => x.id === 'paris-new'))!
    const marks = markPins(pins, new Set(['paris-old']), new Set(), new Set(['paris-new', 'paris-old', 'tokyo']))
    expect(marks.get(paris.key)).toEqual({ hot: true, open: false, selected: 2 })
    const others = pins.filter((p) => p !== paris)
    expect(others.every((p) => !marks.get(p.key)?.hot)).toBe(true)
  })

  it('keeps the selection when the map moves: photos outside the area are counted, not drawn', () => {
    const controller = mapOf()
    const selection = new Set(['paris-new', 'tokyo'])
    controller.setView({ lat: 35.68, lng: 139.69, zoom: 12 })
    const area = new Set(areaOf(controller))
    expect(outsideCount(selection, area)).toBe(1)
    expect(markPins(controller.getSnapshot().pins, new Set(), new Set(), selection).get(controller.getSnapshot().pins[0].key)?.selected).toBe(1)
  })

  it('selecting a pin toggles all its photos, and again takes them off', () => {
    const controller = mapOf()
    controller.setView({ lat: 48.8566, lng: 2.3522, zoom: 8 })
    const pin = controller.getSnapshot().pins.find((p) => p.photos.length === 2)!
    const ids = pin.photos.map((p) => p.id)
    const on = toggleGroup(new Set(['tokyo']), ids)
    expect([...on].sort()).toEqual(['paris-new', 'paris-old', 'tokyo'])
    expect([...toggleGroup(on, ids)]).toEqual(['tokyo'])
  })
})

describe('Select All in This Area', () => {
  it('selects every photo of the area, including those whose tiles are not drawn yet, and adds to the selection held elsewhere', () => {
    const many = Array.from({ length: 5000 }, (_, i) => point(`p${i}`, 48.85 + (i % 100) * 0.0001, 2.35 + Math.floor(i / 100) * 0.0001, new Date(Date.UTC(2026, 0, 1) + i * 60000).toISOString()))
    const all = [...many, point('far', 35.68, 139.69, '2025-01-01T00:00:00Z')]
    const controller = new MapController(fakeProvider().provider, all, 80, null)
    controller.setSize(size)
    controller.setView({ lat: 48.855, lng: 2.352, zoom: 13 })
    const area = areaOf(controller, all)
    expect(area).toHaveLength(5000)
    const held = new Set(['far'])
    const next = new Set([...held, ...area])
    expect(next.size).toBe(5001)
    // The grid draws a few rows, but the selection holds all of them.
    const layout = buildAreaLayout(area.map((id) => ({ id, day: '2026-01-01' })), 420, { minTile: 100, gap: 3, header: 44 })
    const drawn = rowWindow(layout, 0, 600)
    expect(drawn.end - drawn.first).toBeLessThan(10)
    expect(outsideCount(next, new Set(area))).toBe(1)
  })
})

describe('the grid layout', () => {
  const entries: AreaEntry[] = [
    { id: 'a', day: '2026-03-02' },
    { id: 'b', day: '2026-03-02' },
    { id: 'c', day: '2026-03-02' },
    { id: 'd', day: '2026-03-02' },
    { id: 'e', day: '2026-03-01' },
  ]
  const layout = buildAreaLayout(entries, 330, { minTile: 100, gap: 3, header: 44 })

  it('fits as many columns of at least 100 px as there are room for and groups by day under headers', () => {
    expect(layout.columns).toBe(3)
    expect(layout.tile).toBeCloseTo((330 - 12) / 3)
    expect(layout.rows.map((r) => (r.kind === 'header' ? `h:${r.day}:${r.count}` : r.ids.join('')))).toEqual(['h:2026-03-02:4', 'abc', 'd', 'h:2026-03-01:1', 'e'])
    expect(layout.height).toBeGreaterThan(layout.rows[4].y)
  })

  it('always uses the given column count on a phone', () => {
    expect(buildAreaLayout(entries, 390, { minTile: 100, columns: 3, gap: 2, header: 44 }).columns).toBe(3)
  })

  it('finds the rows in a vertical range, and the tiles a drag box touches', () => {
    const { first, end } = rowWindow(layout, 0, 60)
    expect(layout.rows.slice(first, end).map((r) => r.kind)).toEqual(['header', 'tiles'])
    const a = locate(layout, 'a')!
    const c = locate(layout, 'c')!
    expect(tilesTouching(layout, { left: a.x + 1, top: a.y + 1, right: c.x + 1, bottom: a.y + 5 }).sort()).toEqual(['a', 'b', 'c'])
    expect(tilesTouching(layout, { left: 0, top: 0, right: 330, bottom: 10 })).toEqual([])
  })

  it('moves the keyboard focus by one tile, by a row (the same column or the last one of a short row) and to the ends', () => {
    const order = entries.map((e) => e.id)
    expect(stepFrom(layout, order, 'a', 'ArrowRight')).toBe('b')
    expect(stepFrom(layout, order, 'a', 'ArrowLeft')).toBe('a')
    expect(stepFrom(layout, order, 'c', 'ArrowDown')).toBe('d')
    expect(stepFrom(layout, order, 'd', 'ArrowDown')).toBe('e')
    expect(stepFrom(layout, order, 'b', 'ArrowUp')).toBe('b')
    expect(stepFrom(layout, order, 'b', 'End')).toBe('e')
    expect(stepFrom(layout, order, 'b', 'Home')).toBe('a')
  })
})

describe('the phone sheet', () => {
  it('has the snap heights of the design: 112 (204 with a selection), 52 percent, and the whole area', () => {
    expect(snapHeight(0, 800, false)).toBe(112)
    expect(snapHeight(0, 800, true)).toBe(204)
    expect(snapHeight(1, 800, false)).toBe(416)
    expect(snapHeight(2, 800, false)).toBe(800)
  })

  it('goes to the nearest snap on release, and to the next one in its direction after a flick', () => {
    expect(nearestSnap(150, 0, 800, false)).toBe(0)
    expect(nearestSnap(300, 0, 800, false)).toBe(1)
    expect(nearestSnap(700, 0, 800, false)).toBe(2)
    expect(nearestSnap(200, -0.8, 800, false)).toBe(1)
    expect(nearestSnap(500, -0.8, 800, false)).toBe(2)
    expect(nearestSnap(500, 0.8, 800, false)).toBe(1)
    expect(nearestSnap(300, 0.8, 800, false)).toBe(0)
  })
})

describe('the divider', () => {
  it('keeps the grid pane between 320 and 640 px, at most 60 percent of the content, and the map at least 320 px', () => {
    expect(clampGrid(100, 1200)).toBe(320)
    expect(clampGrid(900, 1600)).toBe(640)
    expect(clampGrid(900, 1000)).toBe(600)
    expect(gridLimit(760)).toBe(440)
    expect(clampGrid(420, 760)).toBe(420)
  })
})

describe('GET /photos?bbox= (pending merge of the backend branch)', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('sends west,south,east,north with the paging, and returns the page and the next cursor', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: { items: [{ id: 'x' }], next_cursor: 'c2' } }), { status: 200 })))
    const page = await fetchAreaPage({ south: 48, west: 2, north: 49, east: 3 }, 'c1', 120)
    const url = new URL(String(vi.mocked(fetch).mock.calls[0][0]), 'http://box.test')
    expect(url.pathname).toBe('/api/v1/photos')
    expect(url.searchParams.get('bbox')).toBe('2,48,3,49')
    expect(url.searchParams.get('limit')).toBe('120')
    expect(url.searchParams.get('cursor')).toBe('c1')
    expect(page.next).toBe('c2')
  })

  it('passes an antimeridian box as it is (west greater than east)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: { items: [], next_cursor: null } }), { status: 200 })))
    await fetchAreaPage({ south: -10, west: 170, north: 10, east: -170 }, null, 50)
    const url = new URL(String(vi.mocked(fetch).mock.calls[0][0]), 'http://box.test')
    expect(url.searchParams.get('bbox')).toBe('170,-10,-170,10')
    expect(url.searchParams.has('cursor')).toBe(false)
  })
})

describe('keys after a drag box (focus stays on the page around the split view)', () => {
  const el = (tagName: string, inside = false) => ({ tagName, closest: () => (inside ? {} : null) }) as unknown as EventTarget

  it('reach the split view from the page container and from nowhere, not from fields, menus or dialogs', () => {
    expect(keyBelongsToSplit(el('BODY'))).toBe(true)
    expect(keyBelongsToSplit(el('DIV'))).toBe(true)
    expect(keyBelongsToSplit(el('INPUT', true))).toBe(false)
    expect(keyBelongsToSplit(el('DIV', true))).toBe(false)
    expect(keyBelongsToSplit(null)).toBe(false)
    expect(keyBelongsToSplit({} as EventTarget)).toBe(false)
  })
})

describe('the area the grid holds while the sheet moves', () => {
  const a: Bounds = { south: 48, west: 2, north: 49, east: 3 }
  const b: Bounds = { south: 0, west: 0, north: 0, east: 0 }

  it('is the area at the start of the drag, kept at full, and let go at any lower snap', () => {
    const held = heldArea(null, a, { drag: true })
    expect(held).toBe(a)
    expect(heldArea(held, b, { drag: true })).toBe(a)
    expect(heldArea(held, b, { snap: 2 })).toBe(a)
    expect(heldArea(held, b, { snap: 1 })).toBeNull()
    expect(heldArea(null, a, { snap: 2 })).toBe(a)
    expect(heldArea(a, b, { snap: 0 })).toBeNull()
  })
})
