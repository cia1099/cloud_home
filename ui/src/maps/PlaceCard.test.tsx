import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { pluralKey, translate, type Locale } from '../i18n/locale'
import { I18nContext, type I18n } from '../i18n/useI18n'
import { amapProvider } from './amap'
import type { Placed } from './cluster'
import { googleProvider } from './google'
import { PlaceCard, type PlaceCardProps } from './PlaceCard'
import { subjectFromGps, subjectFromRoad } from './place'
import type { MapProvider } from './provider'

const i18n = (locale: Locale): I18n => ({
  locale,
  setLocale: () => undefined,
  t: (key, params) => translate(locale, key, params),
  bytes: String,
  date: String,
  tn: (base, n, params) => translate(locale, pluralKey(locale, base, n), { n, ...params }),
})

const google = googleProvider({ id: 'google', api_key: 'k', map_id: null, service_path: null }, 'en')
const amap = amapProvider({ id: 'amap', api_key: 'k', map_id: null, service_path: '/api/v1/maps/amap/service' })
const photo = (id: string, taken = '2026-10-03T08:00:00Z'): Placed => ({ id, lat: 48.8566, lng: 2.3522, taken_at: taken })
const many = Array.from({ length: 15 }, (_, i) => photo(`p${i}`, `2026-10-${String(12 - Math.min(i, 9)).padStart(2, '0')}T08:00:00Z`))

const base = (over: Partial<PlaceCardProps> = {}): PlaceCardProps => ({
  subject: subjectFromGps({ latitude: 48.8566, longitude: 2.3522, gcj02_latitude: null, gcj02_longitude: null }),
  nearby: false,
  photos: [photo('a'), photo('b', '2026-10-12T08:00:00Z')],
  source: { id: 'a', day: '2026-10-03', known: { place: 'Paris, FR', place_name: 'Paris' } },
  provider: google,
  lookup: google,
  online: true,
  sheet: false,
  expanded: false,
  keyboard: false,
  onExpand: () => undefined,
  onBack: () => undefined,
  onClose: () => undefined,
  onOpenPhoto: () => undefined,
  ...over,
})

const render = (props: PlaceCardProps, locale: Locale = 'en') => renderToStaticMarkup(<I18nContext value={i18n(locale)}><PlaceCard {...props} /></I18nContext>)
const text = (html: string) => html.replace(/<[^>]+>/g, '|').replace(/\|+/g, ' | ')
const href = (html: string) => /<a [^>]*href="([^"]+)"/.exec(html)?.[1]?.replaceAll('&amp;', '&')

describe('place card of a pin', () => {
  const html = render(base())

  it('opens at once with the offline name, coordinates, date range and the photos', () => {
    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-label="Place details"')
    expect(html).toMatch(/<h2[^>]*>.*Paris.*<\/h2>/)
    expect(html).toContain('48.8566° N, 2.3522° E')
    expect(html).toMatch(/Oct 3\s*[–-]\s*12, 2026/)
    expect(html).toContain('2 photos here')
    expect(html).toContain('aria-label="Photo 1 of 2"')
    expect(html).not.toContain('See All')
  })

  it('shows the address as loading while the lookup runs, and Directions is already usable', () => {
    expect(html).toContain('aria-label="Looking up the address…"')
    expect(href(html)).toBe('https://www.google.com/maps/dir/?api=1&destination=48.856600,2.352200')
    expect(html).toContain('Opens Google Maps with your location as the start.')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer"')
  })

  it('has no Zoom In, no ring of the lightbox, and names the dialog by its title', () => {
    expect(html).not.toContain('pc-zin')
    expect(html).toContain('class="pc desk"')
  })
})

describe('place card of a cluster', () => {
  it('offers Zoom In, and See All plus a "+n" tile past twelve photos', () => {
    const html = render(base({ photos: many, onZoomIn: () => undefined }))
    expect(html).toContain('aria-label="Zoom In"')
    expect(html).toContain('15 photos here')
    expect(html.match(/pc-sp/g)?.length).toBe(13) // 12 thumbnails and the "+3" tile
    expect(html).toContain('>+3<')
    expect(html).toContain('>See All<')
  })

  it('turns into the grid of all its photos, with Back, when expanded', () => {
    const html = render(base({ photos: many, expanded: true }))
    expect(html).toContain('aria-label="Back"')
    expect(html.match(/mp-pt/g)?.length).toBe(15)
    expect(html).not.toContain('Directions')
  })
})

describe('place card of an empty point of the map', () => {
  const spot = subjectFromRoad({ lat: 38.7, lng: -9.1 })

  it('says so, and still gives the name, the coordinates and Directions', () => {
    const html = render(base({ subject: spot, nearby: true, photos: [], source: { id: 'x', day: '2026-10-03', known: { place: 'Lisbon, PT', place_name: 'Lisbon' } } }))
    expect(html).toContain('No photos here')
    expect(html).toContain('None of your photos were taken near this spot.')
    expect(html).toMatch(/<h2[^>]*>.*Selected Spot.*<\/h2>/)
    expect(html).toContain('38.7000° N, 9.1000° W')
    expect(href(html)).toContain('destination=38.700000,-9.100000')
  })

  it('counts the photos nearby, and names the city when the address fails to load offline', () => {
    const html = render(base({ subject: spot, nearby: true, photos: [photo('a'), photo('b')], source: { id: 'x', day: '2026-10-03', known: { place: 'Lisbon, PT', place_name: 'Lisbon' } }, online: false }))
    expect(html).toContain('2 photos nearby')
    expect(text(html)).toContain('Near Lisbon')
  })
})

describe('offline and no-lookup fallbacks', () => {
  it('offline: the offline "city, country" line and a note that the address needs a connection, no retry button', () => {
    const html = render(base({ online: false }))
    expect(html).toContain('The address needs a connection.')
    expect(text(html)).toContain('Paris, France')
    expect(html).not.toContain('Looking up')
    expect(html).not.toContain('Try Again')
  })

  it('maps switched off: no lookup at all, Directions still a plain link', () => {
    const html = render(base({ lookup: null }))
    expect(html).not.toContain('Looking up')
    expect(html).not.toContain('needs a connection')
    expect(text(html)).toContain('Paris, France')
    expect(href(html)).toContain('google.com/maps/dir')
  })

  it('nothing known about the place: "Selected Spot" and the coordinates only', () => {
    const html = render(base({ lookup: null, source: null }))
    expect(html).toMatch(/<h2[^>]*>.*Selected Spot.*<\/h2>/)
    expect(html).toContain('48.8566° N, 2.3522° E')
  })
})

describe('Directions per provider', () => {
  const beijing = subjectFromGps({ latitude: 39.9087, longitude: 116.3975, gcj02_latitude: 39.91, gcj02_longitude: 116.4036 })
  const taipei = subjectFromGps({ latitude: 25.033, longitude: 121.5654, gcj02_latitude: null, gcj02_longitude: null })

  it.each<[string, MapProvider, (url: string) => void]>([
    ['Google Maps', google, (url) => expect(url).toMatch(/^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=39\.91\d+,116\.40\d+$/)],
    ['AMap', amap, (url) => expect(url).toMatch(/^https:\/\/uri\.amap\.com\/navigation\?to=116\.40\d+,39\.91\d+,[^&]+&coordinate=gaode&callnative=1$/)],
  ])('%s: a mainland China point is converted to GCJ-02', (_name, provider, check) => {
    const html = render(base({ subject: beijing, provider, lookup: provider }))
    check(href(html) ?? '')
  })

  it('Taipei is not converted for either provider', () => {
    expect(href(render(base({ subject: taipei })))).toContain('destination=25.033000,121.565400')
    expect(href(render(base({ subject: taipei, provider: amap, lookup: amap })))).toContain('to=121.565400,25.033000,')
  })

  it('names the provider in the caption, in every language', () => {
    expect(render(base({ provider: amap, lookup: amap }), 'en')).toContain('Opens AMap with your location as the start.')
    expect(render(base(), 'zh-Hans')).toContain('在 Google 地图 中打开，以你的当前位置为起点。')
    expect(render(base(), 'zh-Hant')).toContain('路線')
  })

  describe('on an iPhone', () => {
    afterEach(() => vi.unstubAllGlobals())
    const iphone = () => vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148' })
    const links = (html: string) => [...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1]?.replaceAll('&amp;', '&'))

    it('no provider: Apple Maps is the Directions button, with the GCJ-02 point in mainland China', () => {
      iphone()
      const html = render(base({ subject: beijing, provider: null, lookup: null }))
      expect(links(html)).toHaveLength(1)
      expect(href(html)).toMatch(/^https:\/\/maps\.apple\.com\/\?daddr=39\.91\d+,116\.40\d+&dirflg=d$/)
      expect(html).toContain('Opens Apple Maps with your location as the start.')
    })

    it('a provider is first, Apple Maps a second button; Taipei stays WGS-84', () => {
      iphone()
      const html = render(base({ subject: taipei }))
      expect(links(html)).toEqual(['https://www.google.com/maps/dir/?api=1&destination=25.033000,121.565400', 'https://maps.apple.com/?daddr=25.033000,121.565400&dirflg=d'])
      expect(html).toContain('Opens Google Maps with your location')
      expect(render(base({ subject: taipei }), 'zh-Hant')).toContain('Apple 地圖')
    })
  })

  it('no provider on a desktop: no Directions button at all', () => {
    const html = render(base({ provider: null, lookup: null }))
    expect(html).not.toContain('Directions')
    expect(html).not.toContain('href=')
  })
})

describe('place card in the lightbox and on a phone', () => {
  it('is dark over the lightbox and a bottom sheet with a grabber on a phone', () => {
    const html = render(base({ dark: true, sheet: true }))
    expect(html).toContain('pc sheet lbcard')
    expect(html).toContain('mp-grab')
  })

  it('shows placeholders while the nearby photos load', () => {
    expect(render(base({ photos: null }))).toContain('aria-busy="true"')
  })

  it('announces the place when it was opened from the keyboard', () => {
    expect(render(base({ keyboard: true }))).toContain('Place details for Paris')
  })
})
