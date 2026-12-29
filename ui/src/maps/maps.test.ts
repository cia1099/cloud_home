import { describe, expect, it } from 'vitest'
import type { Gps, MapPoint } from '../api/photos'
import { clusterPins, pinSize, type Placed } from './cluster'
import { parseCamera } from './camera'
import { MapController } from './controller'
import { formatCoords, placeParts } from './format'
import { fitView, MIN_ZOOM, spanMeters, toScreen } from './mercator'
import { roadPosition } from './provider'
import { fakeProvider } from './testProvider'

const gps = (latitude: number, longitude: number, gcj: [number, number] | null = null): Gps => ({ latitude, longitude, gcj02_latitude: gcj?.[0] ?? null, gcj02_longitude: gcj?.[1] ?? null })
const point = (id: string, lat: number, lng: number, taken = '2026-01-01T00:00:00Z', gcj: [number, number] | null = null): MapPoint => ({ id, gps: gps(lat, lng, gcj), taken_at: taken })
const size = { w: 800, h: 600 }

describe('mercator', () => {
  it('puts the centre of the view in the middle of the map', () => {
    const at = toScreen({ lat: 48.85, lng: 2.35 }, { lat: 48.85, lng: 2.35, zoom: 10 }, size)
    expect(at.x).toBeCloseTo(400)
    expect(at.y).toBeCloseTo(300)
  })

  it('moves east and north the right way, 256 * 2^zoom px around the world', () => {
    const view = { lat: 0, lng: 0, zoom: 3 }
    expect(toScreen({ lat: 0, lng: 45 }, view, size).x).toBeCloseTo(400 + 256) // 45 degrees = 1/8 of 2048 px
    expect(toScreen({ lat: 10, lng: 0 }, view, size).y).toBeLessThan(300)
  })

  it('fits points inside the padding at a whole zoom, and a single place at the highest zoom', () => {
    const view = fitView([{ lat: 48.8, lng: 2.3 }, { lat: 48.9, lng: 2.4 }], size, 64, 18)
    expect(Number.isInteger(view.zoom)).toBe(true)
    for (const p of [{ lat: 48.8, lng: 2.3 }, { lat: 48.9, lng: 2.4 }]) {
      const s = toScreen(p, view, size)
      expect(s.x).toBeGreaterThanOrEqual(64)
      expect(s.x).toBeLessThanOrEqual(size.w - 64)
      expect(s.y).toBeGreaterThanOrEqual(64)
      expect(s.y).toBeLessThanOrEqual(size.h - 64)
    }
    expect(fitView([{ lat: 1, lng: 1 }], size, 64, 17).zoom).toBe(17)
  })

  it('keeps more room at the bottom when asked to', () => {
    const points = [{ lat: 48.79, lng: 2.3 }, { lat: 48.9, lng: 2.3 }]
    const low = { w: 390, h: 322 }
    const view = fitView(points, low, 64, 18, 112)
    for (const p of points) {
      const { y } = toScreen(p, view, low)
      expect(y).toBeGreaterThanOrEqual(64)
      expect(y).toBeLessThanOrEqual(low.h - 112)
    }
  })

  it('measures how far apart photos are', () => {
    expect(spanMeters([{ lat: 10, lng: 10 }])).toBe(0)
    expect(spanMeters([{ lat: 10, lng: 10 }, { lat: 10.001, lng: 10 }])).toBeCloseTo(111, -1)
  })
})

describe('clusterPins', () => {
  const view = { lat: 48.85, lng: 2.35, zoom: 12 }
  const at = (id: string, lat: number, lng: number): Placed => ({ id, lat, lng, taken_at: '2026-01-01T00:00:00Z' })

  it('merges photos in one cell into a pin led by the newest, at their mean position', () => {
    const photos = [at('new', 48.85, 2.35), at('old', 48.8501, 2.3501), at('far', 48.9, 2.5)]
    const pins = clusterPins(photos, view, size, 80, 60)
    expect(pins.map((p) => [p.key, p.photos.length])).toEqual([['new', 2], ['far', 1]])
    expect(pins[0].x).toBeCloseTo((toScreen(photos[0], view, size).x + toScreen(photos[1], view, size).x) / 2)
  })

  it('leaves out photos far outside the viewport and keeps at most maxPins, biggest first', () => {
    const photos = [at('a', 48.85, 2.35), at('b', 48.85, 2.3501), at('c', 10, 10), at('d', 48.86, 2.36)]
    expect(clusterPins(photos, view, size, 80, 60).flatMap((p) => p.photos.map((x) => x.id)).sort()).toEqual(['a', 'b', 'd'])
    expect(clusterPins(photos, view, size, 80, 1).map((p) => p.key)).toEqual(['a'])
  })

  it('merges neighbouring cells until no two pins, badges included, cover each other', () => {
    // A tight row of points, one per 30 px: every 80 px cell has some, and their pins would touch.
    const perPx = 360 / (256 * 2 ** 12)
    const photos = Array.from({ length: 40 }, (_, i) => at(`p${i}`, 48.85 - (i % 3) * perPx * 20, 2.35 + (i - 20) * perPx * 30))
    const pins = clusterPins(photos, view, size, 80, 60)
    const boxes = pins.map((p) => ({ left: p.x - pinSize(p.photos.length) / 2, right: p.x + pinSize(p.photos.length) / 2 + 9, top: p.y - pinSize(p.photos.length) / 2 - 9, bottom: p.y + pinSize(p.photos.length) / 2 }))
    expect(pins.length).toBeGreaterThan(1)
    for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) expect(a.left >= b.right || b.left >= a.right || a.top >= b.bottom || b.top >= a.bottom).toBe(true)
    for (const pin of pins) expect(pin.key).toBe(pin.photos[0].id)
  })

  it('sizes pins 44, 48, 56, 64 by count', () => {
    expect([1, 2, 9, 10, 99, 100].map(pinSize)).toEqual([44, 48, 48, 56, 56, 64])
  })
})

describe('roadPosition and coordinates', () => {
  it('uses GCJ-02 where the server gives it (mainland China) and WGS-84 elsewhere', () => {
    const beijing = gps(39.9087, 116.3975, [39.9100, 116.4036])
    expect(roadPosition(beijing)).toEqual({ lat: 39.91, lng: 116.4036 })
    expect(roadPosition(gps(48.8566, 2.3522))).toEqual({ lat: 48.8566, lng: 2.3522 })
  })

  it('formats decimal degrees with the hemisphere and names the country of "City, CC"', () => {
    expect(formatCoords(48.8566, 2.3522, 'en')).toBe('48.8566° N, 2.3522° E')
    expect(formatCoords(-33.8688, -70.5, 'en')).toBe('33.8688° S, 70.5000° W')
    expect(placeParts('Paris, FR', 'Paris', 'en')).toEqual({ city: 'Paris', country: 'France' })
    expect(placeParts('Paris, FR', '巴黎', 'zh-Hans-CN')).toEqual({ city: '巴黎', country: '法国' })
    expect(placeParts('Nowhere', null, 'en')).toEqual({ city: '', country: '' })
  })
})

describe('MapController with a fake provider', () => {
  const element = {} as HTMLElement
  const points = [point('a', 48.8566, 2.3522), point('b', 48.8567, 2.3523), point('c', 35.68, 139.69), point('bj', 39.9087, 116.3975, '2025-01-01T00:00:00Z', [39.91, 116.4036])]

  it('requests nothing from the provider until the map is attached, then loads and creates it once', async () => {
    const { provider, log } = fakeProvider()
    const controller = new MapController(provider, points, 80, null)
    controller.setSize(size)
    expect(log).toEqual([])
    await controller.attach(element, { theme: 'light', lang: 'en' })
    expect(log).toEqual(['load', 'create:light'])
    expect(controller.getSnapshot().status).toBe('ready')
  })

  it('shows all photos on first sizing: one pin per place, the Paris pair merged', () => {
    const controller = new MapController(fakeProvider().provider, points, 80, null)
    controller.setSize(size)
    const { pins, view } = controller.getSnapshot()
    expect(view.zoom).toBeLessThan(5)
    expect(pins.map((p) => p.photos.length).sort()).toEqual([1, 1, 2])
  })

  it('places Beijing by its GCJ-02 position', () => {
    const controller = new MapController(fakeProvider().provider, [points[3]], 80, null)
    controller.setSize(size)
    controller.zoomBy(0)
    const pin = controller.getSnapshot().pins[0]
    const { view } = controller.getSnapshot()
    expect(pin.x).toBeCloseTo(toScreen({ lat: 39.91, lng: 116.4036 }, view, size).x)
    expect(pin.x).not.toBeCloseTo(toScreen({ lat: 39.9087, lng: 116.3975 }, view, size).x, 0)
  })

  it('offers to zoom into a cluster that can be separated, and not one that cannot', () => {
    const near = [point('a', 48.85, 2.35), point('b', 48.86, 2.36), point('c', 48.85, 2.35)]
    const controller = new MapController(fakeProvider().provider, near, 80, null)
    controller.setSize(size)
    controller.setView({ lat: 48.855, lng: 2.79, zoom: 6 }) // the three photos sit well inside one 80 px cell
    const pin = controller.getSnapshot().pins[0]
    expect(pin.photos).toHaveLength(3)
    const before = controller.getSnapshot().view.zoom
    expect(controller.zoomTarget(pin)).not.toBeNull()
    controller.zoomToPin(pin)
    expect(controller.getSnapshot().view.zoom).toBeGreaterThan(before)

    const same = new MapController(fakeProvider().provider, [point('x', 48.85, 2.35), point('y', 48.85, 2.35)], 80, null)
    same.setSize(size)
    expect(same.zoomTarget(same.getSnapshot().pins[0])).toBeNull()
  })

  it('follows the provider camera after a pan, and recreates the map for dark mode at the same place', async () => {
    const { provider, log, handles } = fakeProvider()
    const controller = new MapController(provider, points, 80, null)
    controller.setSize(size)
    await controller.attach(element, { theme: 'light', lang: 'en' })
    handles[0].view = { lat: 48.8566, lng: 2.3522, zoom: 14 }
    handles[0].settle()
    expect(controller.getSnapshot().view.zoom).toBe(14)
    controller.setLook({ theme: 'dark', lang: 'en' })
    expect(log.slice(-2)).toEqual(['destroy', 'create:dark'])
    expect(handles[1].options.view.zoom).toBe(14)
  })

  it('keeps the pins when the provider cannot be loaded (offline, blocked key)', async () => {
    const controller = new MapController(fakeProvider({ failLoad: true }).provider, points, 80, null)
    controller.setSize(size)
    await controller.attach(element, { theme: 'light', lang: 'en' })
    expect(controller.getSnapshot().status).toBe('failed')
    expect(controller.getSnapshot().pins.length).toBeGreaterThan(0)
  })

  it('shows the rejected-key state when the provider refuses the key, keeping the pins', async () => {
    const { provider, rejectKey } = fakeProvider()
    const controller = new MapController(provider, points, 80, null)
    controller.setSize(size)
    await controller.attach(element, { theme: 'light', lang: 'en' })
    expect(controller.getSnapshot().status).toBe('ready')
    rejectKey()
    expect(controller.getSnapshot().status).toBe('rejected')
    expect(controller.getSnapshot().pins.length).toBeGreaterThan(0)
    controller.setLook({ theme: 'dark', lang: 'en' })
    expect(controller.getSnapshot().status).toBe('rejected')
  })

  it('hears a rejection that came before the map was attached', async () => {
    const { provider, rejectKey } = fakeProvider()
    rejectKey()
    const controller = new MapController(provider, points, 80, null)
    await controller.attach(element, { theme: 'light', lang: 'en' })
    expect(controller.getSnapshot().status).toBe('rejected')
  })

  it('focuses a photo at street level and returns its pin', () => {
    const controller = new MapController(fakeProvider().provider, points, 80, null)
    controller.setSize(size)
    const pin = controller.focus('b')
    expect(pin?.photos.map((p) => p.id)).toContain('b')
    expect(controller.getSnapshot().view.zoom).toBe(15)
  })

  it('pans by a screen distance (arrow keys), keeping the zoom', () => {
    const controller = new MapController(fakeProvider().provider, points, 80, null)
    controller.setSize(size)
    controller.setView({ lat: 48.85, lng: 2.35, zoom: 10 })
    controller.panBy(100, 0)
    const { view } = controller.getSnapshot()
    expect(view.zoom).toBe(10)
    expect(view.lng).toBeGreaterThan(2.35)
    expect(view.lat).toBeCloseTo(48.85, 6)
  })

  it('stops listening after destroy', async () => {
    const { provider, log } = fakeProvider()
    const controller = new MapController(provider, points, 80, null)
    controller.setSize(size)
    await controller.attach(element, { theme: 'light', lang: 'en' })
    controller.destroy()
    expect(log.at(-1)).toBe('destroy')
  })

  it('opens at the remembered camera and does not re-fit to all photos when it gets its size', () => {
    const start = { lat: 35.68, lng: 139.69, zoom: 12 }
    const controller = new MapController(fakeProvider().provider, points, 80, start)
    controller.setSize(size)
    expect(controller.getSnapshot().view).toEqual(start)
  })

  it('fits exactly the photos asked for, ignores unknown ids', () => {
    const controller = new MapController(fakeProvider().provider, points, 80, null)
    controller.setSize(size)
    controller.fitPhotos(new Set(['c', 'gone']))
    const { view } = controller.getSnapshot()
    expect(view.lat).toBeCloseTo(35.68, 3)
    expect(view.zoom).toBe(17) // one place: the highest zoom allowed
    controller.fitPhotos(new Set(['gone']))
    expect(controller.getSnapshot().view).toBe(view)
    controller.fitPhotos(new Set(['a', 'c']))
    const both = controller.getSnapshot().view
    expect(both.zoom).toBeLessThan(5)
    expect(both.lng).toBeGreaterThan(2.3)
    expect(both.lng).toBeLessThan(139.7)
  })

  it('a resize after keepView does not move the map', () => {
    const controller = new MapController(fakeProvider().provider, points, 80, null)
    controller.keepView()
    controller.setSize(size)
    expect(controller.getSnapshot().view.zoom).toBe(MIN_ZOOM)
  })
})

describe('remembered camera', () => {
  const saved = JSON.stringify({ provider: 'google', lat: 1.5, lng: 103.8, zoom: 11.5 })
  it('reads a camera saved on the same provider', () => {
    expect(parseCamera(saved, 'google')).toEqual({ lat: 1.5, lng: 103.8, zoom: 11.5 })
  })
  it('ignores another provider (its coordinates differ), nothing saved, and garbage', () => {
    expect(parseCamera(saved, 'amap')).toBeNull()
    expect(parseCamera(null, 'google')).toBeNull()
    expect(parseCamera('nope', 'google')).toBeNull()
    expect(parseCamera('null', 'google')).toBeNull()
    expect(parseCamera(JSON.stringify({ provider: 'google', lat: 1, lng: 'x', zoom: 3 }), 'google')).toBeNull()
  })
})
