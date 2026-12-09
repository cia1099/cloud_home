import { describe, expect, it, vi } from 'vitest'
import type { ProviderConfig } from '../api/maps'
import type { Gps } from '../api/photos'
import { amapProvider } from './amap'
import type { Placed } from './cluster'
import { directionsLinks, isApple } from './directions'
import { dateRange } from './format'
import { fromRoad, toRoad } from './gcj02'
import { googleProvider } from './google'
import { fromScreen, toScreen } from './mercator'
import { clickRadiusM, MIN_RADIUS_M, nearestPhoto, photosWithin, subjectFromGps, subjectFromRoad, subjectOfPhotos } from './place'

const BEIJING = { lat: 39.9087, lng: 116.3975 } // Tiananmen, WGS-84
const TAIPEI = { lat: 25.0330, lng: 121.5654 }
const google = googleProvider({ id: 'google', api_key: 'test-key', map_id: null, service_path: null } satisfies ProviderConfig, 'en')
const amap = amapProvider({ id: 'amap', api_key: 'test-key', map_id: null, service_path: '/api/v1/maps/amap/service' })

describe('GCJ-02 for points that are not photos', () => {
  it('shifts Beijing by the known offset and leaves Taiwan, Hong Kong, Macau, Korea and Japan alone', () => {
    const road = toRoad(BEIJING)
    expect(road.lat - BEIJING.lat).toBeCloseTo(0.0013, 3)
    expect(road.lng - BEIJING.lng).toBeCloseTo(0.0061, 3)
    for (const wgs of [TAIPEI, { lat: 22.3193, lng: 114.1694 }, { lat: 22.1987, lng: 113.5439 }, { lat: 37.5665, lng: 126.978 }, { lat: 33.5902, lng: 130.4017 }, { lat: 48.8566, lng: 2.3522 }]) {
      expect(toRoad(wgs)).toEqual(wgs)
    }
  })

  it('converts across the mainland and gets the point back', () => {
    for (const wgs of [BEIJING, { lat: 31.2304, lng: 121.4737 }, { lat: 30.5728, lng: 104.0668 }, { lat: 29.65, lng: 91.1 }, { lat: 43.8256, lng: 87.6168 }, { lat: 20.0444, lng: 110.1989 }]) {
      const road = toRoad(wgs)
      expect(road).not.toEqual(wgs)
      const back = fromRoad(road)
      expect(back.lat).toBeCloseTo(wgs.lat, 6)
      expect(back.lng).toBeCloseTo(wgs.lng, 6)
    }
  })

  it('maps a screen point back to the map and a click to its subject', () => {
    const view = { lat: 48.85, lng: 2.35, zoom: 12 }
    const size = { w: 800, h: 600 }
    const at = fromScreen({ x: 123, y: 456 }, view, size)
    const back = toScreen(at, view, size)
    expect(back.x).toBeCloseTo(123, 6)
    expect(back.y).toBeCloseTo(456, 6)
    const subject = subjectFromRoad(toRoad(BEIJING))
    expect(subject.wgs.lat).toBeCloseTo(BEIJING.lat, 6)
  })
})

describe('what a card is about', () => {
  const at = (id: string, lat: number, lng: number, taken = '2026-01-01T00:00:00Z'): Placed => ({ id, lat, lng, taken_at: taken })
  const photos = [at('a', 48.8566, 2.3522), at('b', 48.8567, 2.3523), at('far', 48.9, 2.5), at('lisbon', 38.7, -9.1)]

  it('takes the photos within 48 screen px of a click, never less than 100 m, newest first', () => {
    const view = { lat: 48.85, lng: 2.35, zoom: 18 }
    expect(clickRadiusM({ lat: 48.85, lng: 2.35 }, view)).toBe(MIN_RADIUS_M)
    expect(clickRadiusM({ lat: 48.85, lng: 2.35 }, { ...view, zoom: 8 })).toBeGreaterThan(10_000)
    expect(photosWithin(photos, { lat: 48.8566, lng: 2.3522 }, MIN_RADIUS_M).map((p) => p.id)).toEqual(['a', 'b'])
    expect(photosWithin(photos, { lat: 10, lng: 10 }, MIN_RADIUS_M)).toEqual([])
  })

  it('finds the nearest photo within a limit', () => {
    expect(nearestPhoto(photos, { lat: 48.86, lng: 2.36 }, 50_000)?.id).toBe('b')
    expect(nearestPhoto(photos, { lat: 0, lng: 0 }, 50_000)).toBeNull()
  })

  it('centres a pin on the mean of its photos and a photo on its own position (GCJ-02 pair for mainland China)', () => {
    expect(subjectOfPhotos([at('a', 10, 20), at('b', 12, 24)]).road).toEqual({ lat: 11, lng: 22 })
    const gps: Gps = { latitude: 39.9087, longitude: 116.3975, gcj02_latitude: 39.91, gcj02_longitude: 116.4036 }
    expect(subjectFromGps(gps)).toEqual({ wgs: { lat: 39.9087, lng: 116.3975 }, road: { lat: 39.91, lng: 116.4036 } })
  })

  it('writes one date for one day and a range for several, in the interface language', () => {
    expect(dateRange([], 'en')).toBeNull()
    expect(dateRange(['2026-10-03T08:00:00Z', '2026-10-03T20:00:00Z'], 'en')).toBe('Oct 3, 2026')
    expect(dateRange(['2026-10-12T08:00:00Z', '2026-10-03T08:00:00Z'], 'en')).toMatch(/Oct 3\s*[–-]\s*12, 2026/)
    expect(dateRange(['2026-10-03T08:00:00Z', '2026-10-12T08:00:00Z'], 'zh-Hans-CN')).toMatch(/2026.10.3/)
  })
})

describe('Directions links', () => {
  const query = (url: string) => new URL(url).searchParams

  it('Google Maps: the destination only, no origin and no travel mode; Taipei is not shifted', () => {
    const taipei = new URL(google.directionsUrl(TAIPEI, 'Taipei 101'))
    expect(taipei.origin + taipei.pathname).toBe('https://www.google.com/maps/dir/')
    expect(taipei.searchParams.get('api')).toBe('1')
    expect(taipei.searchParams.get('destination')).toBe('25.033000,121.565400')
    expect(taipei.searchParams.has('origin')).toBe(false)
    expect(taipei.searchParams.has('travelmode')).toBe(false)
  })

  it('Google Maps in mainland China: the destination is GCJ-02, not the raw WGS-84 pin', () => {
    const [lat, lng] = (query(google.directionsUrl(BEIJING, 'Tiananmen')).get('destination') ?? '').split(',').map(Number)
    expect(lat - BEIJING.lat).toBeCloseTo(0.0013, 3)
    expect(lng - BEIJING.lng).toBeCloseTo(0.0061, 3)
  })

  it('AMap: longitude first, the name encoded, GCJ-02 declared; Beijing shifted and Taipei not', () => {
    const beijing = amap.directionsUrl(BEIJING, '天安门 & 广场')
    expect(beijing.startsWith('https://uri.amap.com/navigation?to=')).toBe(true)
    const [lng, lat, name] = (query(beijing).get('to') ?? '').split(',')
    expect(Number(lng) - BEIJING.lng).toBeCloseTo(0.0061, 3)
    expect(Number(lat) - BEIJING.lat).toBeCloseTo(0.0013, 3)
    expect(name).toBe('天安门 & 广场')
    expect(beijing).toContain(encodeURIComponent('天安门 & 广场'))
    expect(query(beijing).get('coordinate')).toBe('gaode')
    expect(query(beijing).get('callnative')).toBe('1')
    expect(query(beijing).has('from')).toBe(false)
    expect(query(amap.directionsUrl(TAIPEI, 'Taipei')).get('to')).toBe('121.565400,25.033000,Taipei')
  })

  it('without a provider: a geo: link on a non-Apple touch device (WGS-84, as the scheme says), nothing on a desktop', () => {
    expect(directionsLinks(null, BEIJING, 'Tiananmen Sq.', true, false)).toEqual([
      { kind: 'geo', href: 'geo:39.908700,116.397500?q=39.908700,116.397500(Tiananmen%20Sq.)' },
    ])
    expect(directionsLinks(null, BEIJING, 'Beijing', false, false)).toEqual([])
    expect(directionsLinks(google, BEIJING, 'Beijing', false, false)).toEqual([{ kind: 'provider', href: google.directionsUrl(BEIJING, 'Beijing') }])
  })

  it('on Apple devices Apple Maps is always offered: alone without a provider, after the provider with one', () => {
    expect(directionsLinks(null, TAIPEI, 'x', true, true)).toEqual([{ kind: 'apple', href: 'https://maps.apple.com/?daddr=25.033000,121.565400&dirflg=d' }])
    expect(directionsLinks(null, TAIPEI, 'x', false, true).map((l) => l.kind)).toEqual(['apple'])
    expect(directionsLinks(google, TAIPEI, 'x', true, true).map((l) => l.kind)).toEqual(['provider', 'apple'])
    expect(directionsLinks(amap, TAIPEI, 'x', false, true).map((l) => l.kind)).toEqual(['provider', 'apple'])
  })

  it('Apple Maps gets GCJ-02 for a mainland China point and WGS-84 elsewhere', () => {
    const road = toRoad(BEIJING)
    expect(directionsLinks(null, BEIJING, 'x', true, true)[0]?.href).toBe(
      `https://maps.apple.com/?daddr=${road.lat.toFixed(6)},${road.lng.toFixed(6)}&dirflg=d`,
    )
    expect(road.lat).not.toBeCloseTo(BEIJING.lat, 4)
    expect(directionsLinks(google, TAIPEI, 'x', false, true)[1]?.href).toContain('daddr=25.033000,121.565400')
  })

  it('recognises iPhone, iPad (also as a Mac user agent) and Mac, not Android or Windows', () => {
    expect(isApple('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148')).toBe(true)
    expect(isApple('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15')).toBe(true)
    expect(isApple('Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36')).toBe(false)
    expect(isApple('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130')).toBe(false)
  })

  it('building a link makes no request and opens nothing', () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    vi.stubGlobal('open', fetch)
    directionsLinks(google, BEIJING, 'x', true, true)
    directionsLinks(amap, TAIPEI, 'x', true, true)
    directionsLinks(null, TAIPEI, 'x', true, false)
    expect(fetch).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })
})
