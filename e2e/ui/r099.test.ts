// R-099 Photos "By Place" and the Map split view (map plus a grid of the photos in the visible area) in a real browser
// against the real server, with a FAKE map provider:
// the Google Maps script request is answered by the test (a tiny stand-in SDK), so no network and no key are needed.
// The server reads its provider list from $HOME/.config/cloud_home/maps.env: server A gets a throwaway HOME with a fake key,
// server B has no HOME at all (no provider configured).
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Browser, BrowserContext, Page } from 'playwright-core'
import { LOCALES, translate, type Locale } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { launch, startServer, USER_PASSWORD, type Server } from './harness'
import { shot } from './media'
import { api, baseJpegs, register, upload, withExifDate, withExifGps, type Account } from './photos_data'

const BROWSER_LANG: Record<Locale, string> = { en: 'en-US', 'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW' }
const t = (key: MessageKey, params?: Record<string, string | number>, locale: Locale = 'en') => translate(locale, key, params)

interface Shot {
  name: string
  date: string
  gps: [number, number] | null
}
// Four photos in central Paris 50 m apart, two at exactly one spot in Tokyo, one in Beijing, two without GPS.
const ALICE: Shot[] = [
  { name: 'paris-1.jpg', date: '2024:05:01 10:00:00', gps: [48.8566, 2.3522] },
  { name: 'paris-2.jpg', date: '2024:05:03 10:00:00', gps: [48.8568, 2.3524] },
  { name: 'paris-3.jpg', date: '2024:05:02 10:00:00', gps: [48.8564, 2.3520] },
  { name: 'paris-4.jpg', date: '2023:01:01 10:00:00', gps: [48.8569, 2.3517] },
  { name: 'tokyo-1.jpg', date: '2024:07:01 10:00:00', gps: [35.6895, 139.6917] },
  { name: 'tokyo-2.jpg', date: '2022:07:02 10:00:00', gps: [35.6895, 139.6917] },
  { name: 'beijing-1.jpg', date: '2021:10:01 10:00:00', gps: [39.9042, 116.4074] },
  { name: 'nogps-1.jpg', date: '2024:09:01 10:00:00', gps: null },
  { name: 'nogps-2.jpg', date: '2020:01:01 10:00:00', gps: null },
]
// Thirteen photos within 20 m in London, one per day.
const CAROL: Shot[] = Array.from({ length: 13 }, (_, i) => ({ name: `london-${i + 1}.jpg`, date: `2024:08:${String(i + 1).padStart(2, '0')} 10:00:00`, gps: [51.5007 + i * 0.00001, -0.1246] }))
// What the AMap site holds: one photo in Beijing (inside mainland China) and one in Taipei (not converted).
const ASIA: Shot[] = [
  { name: 'beijing-a.jpg', date: '2024:05:01 10:00:00', gps: [39.9042, 116.4074] },
  { name: 'taipei-a.jpg', date: '2024:05:02 10:00:00', gps: [25.033, 121.5654] },
]
// Twenty photos in Rome (one per day, 2024) and three in Oslo (2020): the grid is tall, and the Oslo photos sit below the fold.
const DANA: Shot[] = [
  ...Array.from({ length: 20 }, (_, i): Shot => ({ name: `rome-${i + 1}.jpg`, date: `2024:06:${String(i + 1).padStart(2, '0')} 10:00:00`, gps: [41.9028 + i * 0.00002, 12.4964] })),
  ...Array.from({ length: 3 }, (_, i): Shot => ({ name: `oslo-${i + 1}.jpg`, date: `2020:01:${String(i + 1).padStart(2, '0')} 10:00:00`, gps: [59.9139, 10.7522 + i * 0.00002] })),
]
// A small library the tests are free to move to Trash for good.
const ERIN: Shot[] = Array.from({ length: 3 }, (_, i) => ({ name: `madrid-${i + 1}.jpg`, date: `2024:03:0${i + 1} 10:00:00`, gps: [40.4168 + i * 0.00002, -3.7038] }))
// Four photos along one parallel, 0.2 degrees apart: a map at street level sees two of them, and a pan moves the pair.
const FRANK: Shot[] = [0, 1, 2, 3].map((i) => ({ name: `row-${i + 1}.jpg`, date: `2024:0${i + 1}:01 10:00:00`, gps: [10, 0.2 * i] }))
const BOB: Shot[] = [{ name: 'sydney-bob.jpg', date: '2024:06:01 10:00:00', gps: [-33.8688, 151.2093] }]
// What By Place must show, newest first inside each section: France (4), Japan (2), China (1), then No Location.
const PLACE_ORDER = ['paris-2.jpg', 'paris-3.jpg', 'paris-1.jpg', 'paris-4.jpg', 'tokyo-1.jpg', 'tokyo-2.jpg', 'beijing-1.jpg', 'nogps-1.jpg', 'nogps-2.jpg']
/** The photos of ALICE with a position, newest first: what the grid shows when the whole map is in view. */
const AREA_ORDER = ['tokyo-1.jpg', 'paris-2.jpg', 'paris-3.jpg', 'paris-1.jpg', 'paris-4.jpg', 'tokyo-2.jpg', 'beijing-1.jpg']
const DATE_ORDER = ['nogps-1.jpg', 'tokyo-1.jpg', 'paris-2.jpg', 'paris-3.jpg', 'paris-1.jpg', 'paris-4.jpg', 'tokyo-2.jpg', 'beijing-1.jpg', 'nogps-2.jpg']

/** Stand-in for the Google Maps JavaScript API: draws a flat colour, pans when dragged, remembers how the app created it and where the camera went. */
const FAKE_SDK = `(() => {
  const log = (window.__fakeMaps = { created: [], cameras: [] })
  class Map {
    constructor(el, o) {
      this.c = o.center; this.z = o.zoom; this.l = {}
      el.dataset.fake = o.colorScheme
      el.style.background = o.colorScheme === 'DARK' ? '#223' : '#cde'
      log.created.push({ scheme: o.colorScheme, zoom: o.zoom, interactive: o.gestureHandling !== 'none' })
      // A drag pans like the real map: the camera moves while the pointer does, and 'idle' fires when it is released.
      const world = () => 256 * Math.pow(2, this.z)
      const yOf = (lat) => (0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI)) * world()
      const latOf = (y) => ((2 * Math.atan(Math.exp((0.5 - y / world()) * 2 * Math.PI)) - Math.PI / 2) * 180) / Math.PI
      let from = null
      el.addEventListener('pointerdown', (e) => { from = { x: e.clientX, y: e.clientY, c: this.c } })
      window.addEventListener('pointermove', (e) => {
        if (!from) return
        this.c = { lat: latOf(yOf(from.c.lat) - (e.clientY - from.y)), lng: from.c.lng - ((e.clientX - from.x) * 360) / world() }
      })
      window.addEventListener('pointerup', () => { if (from) { from = null; setTimeout(() => this.l.idle && this.l.idle(), 0) } })
    }
    getCenter() { return { lat: () => this.c.lat, lng: () => this.c.lng } }
    getZoom() { return this.z }
    moveCamera(c) { this.c = c.center; this.z = c.zoom; log.cameras.push(c.zoom); setTimeout(() => this.l.idle && this.l.idle(), 0) }
    addListener(e, f) { this.l[e] = f }
  }
  class Geocoder {
    async geocode() { return { results: [{ formatted_address: '1 Fake Street, Faketown', address_components: [{ long_name: 'Fake Square', types: ['point_of_interest'] }] }] } }
  }
  window.google = { maps: { importLibrary: async (name) => (name === 'geocoding' ? { Geocoder } : { Map }) } }
})()`

/** Stand-in for AMap JS API 2.0: a flat colour, a geocoder with a fixed answer; no network. */
const FAKE_AMAP = `(() => {
  class Map {
    constructor(el, o) { this.c = o.center; this.z = o.zoom; this.l = {}; el.style.background = '#cde' }
    getZoom() { return this.z }
    getCenter() { return { lng: this.c[0], lat: this.c[1] } }
    setZoomAndCenter(z, c) { this.z = z; this.c = c; setTimeout(() => this.l.moveend && this.l.moveend(), 0) }
    on(e, f) { this.l[e] = f }
    destroy() {}
  }
  class Geocoder {
    getAddress(at, done) { done('complete', { regeocode: { formattedAddress: '1 Fake Lane, Fakeville', addressComponent: { neighborhood: 'Fake Hutong' } } }) }
  }
  window.AMap = { Map, Geocoder, plugin: (names, ready) => ready() }
})()`

type Person = 'alice' | 'bob' | 'carol' | 'dana' | 'erin' | 'frank'
interface Site {
  server: Server
  people: Partial<Record<Person, Account>>
  alice: Account
  ids: Map<string, string>
}

let browser: Browser
let bases: Buffer[]
let home: string
let amapHome: string
let withMaps: Site
let noMaps: Site
let amap: Site

async function seed(server: Server, shots: Partial<Record<Person, Shot[]>>): Promise<Site> {
  const people: Partial<Record<Person, Account>> = {}
  const ids = new Map<string, string>()
  for (const [name, list] of Object.entries(shots) as [Person, Shot[]][]) {
    const who = await register(server.url, name, USER_PASSWORD)
    people[name] = who
    for (const [i, s] of list.entries()) {
      const base = bases[i % bases.length]
      const bytes = s.gps ? withExifGps(base, s.date, s.gps[0], s.gps[1]) : withExifDate(base, s.date)
      ids.set(s.name, await upload(server.url, who, s.name, bytes, 'image/jpeg'))
    }
  }
  // The place and GPS are read in the background after the upload.
  for (const [name, list] of Object.entries(shots) as [Person, Shot[]][]) {
    const count = list.filter((s) => s.gps).length
    for (let tries = 0; ; tries++) {
      const points = await mapPoints(server, people[name]!)
      if (points.length === count) break
      if (tries > 100) throw new Error(`GPS of ${name} not read: ${points.length}/${count}`)
      await Bun.sleep(100)
    }
  }
  return { server, people, alice: people.alice!, ids }
}

interface Point {
  id: string
  gps: { latitude: number; longitude: number; gcj02_latitude: number | null; gcj02_longitude: number | null }
}
async function mapPoints(server: Server, who: Account, query = ''): Promise<Point[]> {
  const r = await api(server.url, '/photos/map' + query, { token: who.token })
  expect(r.status).toBe(200)
  return ((await r.json()) as { data: { points: Point[] } }).data.points
}

beforeAll(async () => {
  browser = await launch()
  bases = await baseJpegs(browser)
  home = mkdtempSync(join(tmpdir(), 'ch-maps-home-'))
  mkdirSync(join(home, '.config', 'cloud_home'), { recursive: true })
  const env = join(home, '.config', 'cloud_home', 'maps.env')
  writeFileSync(env, 'MAPS_GOOGLE_API_KEY=FAKE_BROWSER_KEY\n')
  chmodSync(env, 0o600)
  withMaps = await seed(await startServer({ HOME: home }), { alice: ALICE, bob: BOB, carol: CAROL, dana: DANA, erin: ERIN, frank: FRANK })
  noMaps = await seed(await startServer(), { alice: ALICE })
  amapHome = mkdtempSync(join(tmpdir(), 'ch-amap-home-'))
  mkdirSync(join(amapHome, '.config', 'cloud_home'), { recursive: true })
  const amapEnv = join(amapHome, '.config', 'cloud_home', 'maps.env')
  writeFileSync(amapEnv, 'MAPS_AMAP_KEY=FAKE_AMAP_KEY\nMAPS_AMAP_SECURITY_CODE=FAKE_CODE\n')
  chmodSync(amapEnv, 0o600)
  amap = await seed(await startServer({ HOME: amapHome }), { alice: ASIA })
}, 120_000)

const opened: BrowserContext[] = []
afterEach(async () => {
  for (const c of opened.splice(0)) await c.close().catch(() => undefined)
})
afterAll(async () => {
  await browser?.close()
  withMaps?.server.stop()
  noMaps?.server.stop()
  amap?.server.stop()
  for (const dir of [home, amapHome]) if (dir) rmSync(dir, { recursive: true, force: true })
})

interface Opts {
  locale?: Locale
  scheme?: 'light' | 'dark'
  who?: Person
  /** Tall enough that every section of the sample library is on screen (the wall draws only what is visible). */
  tall?: boolean
  /** A phone-sized touch window (the split view is a map with a photo sheet there). */
  phone?: boolean
}
interface Opened {
  page: Page
  /** Every request that did not go to the Cloud Home server. */
  external: string[]
  ctx: BrowserContext
}

async function open(site: Site, o: Opts = {}): Promise<Opened> {
  const ctx = await browser.newContext({
    locale: BROWSER_LANG[o.locale ?? 'en'],
    colorScheme: o.scheme ?? 'light',
    viewport: o.phone ? { width: 390, height: 844 } : { width: 1280, height: o.tall ? 2600 : 800 },
    hasTouch: o.phone ?? false,
  })
  ctx.setDefaultTimeout(15_000)
  opened.push(ctx)
  const external: string[] = []
  await ctx.route(
    (url) => !url.href.startsWith(site.server.url),
    (route) => {
      external.push(route.request().url())
      const sdk = route.request().url().startsWith('https://maps.googleapis.com/') ? FAKE_SDK : route.request().url().startsWith('https://webapi.amap.com/') ? FAKE_AMAP : null
      return sdk ? route.fulfill({ contentType: 'application/javascript', body: sdk }) : route.abort()
    },
  )
  const who = site.people[o.who ?? 'alice']!
  expect((await ctx.request.post(site.server.url + '/api/v1/auth/login', { data: { identifier: who.email, password: USER_PASSWORD } })).status()).toBe(200)
  return { ctx, page: await ctx.newPage(), external }
}

const radio = (page: Page, view: 'date' | 'place' | 'map', locale: Locale = 'en') => page.getByRole('radio', { name: t(`view.${view}`, undefined, locale), exact: true })
const waitTiles = (page: Page, count: number) => page.waitForFunction((n) => document.querySelectorAll('.ph[role="option"]').length === n, count)
/** The file names in the order the grid shows them (top to bottom, left to right). */
async function shownNames(site: Site, page: Page): Promise<string[]> {
  const byId = new Map([...site.ids].map(([name, id]) => [id, name]))
  const ids = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.ph[role="option"]')].sort((a, b) => a.offsetTop - b.offsetTop || a.offsetLeft - b.offsetLeft).map((e) => e.dataset.id!),
  )
  return ids.map((id) => byId.get(id)!)
}
const headers = (page: Page) => page.locator('.phdrs .ph-hdr .t').allTextContents()
const fakeLog = (page: Page) => page.evaluate(() => (window as unknown as { __fakeMaps: { created: { scheme: string; zoom: number; interactive: boolean }[]; cameras: number[] } }).__fakeMaps)
const pins = (page: Page) => page.locator('.mp-pins .mp-pin')
const pinCounts = async (page: Page) => (await pins(page).evaluateAll((els) => els.map((e) => Number(e.querySelector('.mp-bdg')?.textContent ?? 1)))).sort((a, b) => b - a)
const lastZoom = async (page: Page) => (await fakeLog(page)).cameras.at(-1)!

async function openMap(page: Page, site: Site): Promise<void> {
  await page.goto(site.server.url + '/photos')
  await radio(page, 'map').click()
  await page.getByRole('button', { name: t('map.turn_on') }).click()
  await mapReady(page)
}
/** Pins draw before the provider's tiles are ready: wait for the provider to be done. */
async function mapReady(page: Page): Promise<void> {
  await pins(page).first().waitFor()
  await page.locator('.mp-chip.loading').waitFor({ state: 'detached' })
}

describe('By Date | By Place', () => {
  test('By Date is the default; By Place groups country, city, newest first, No Location last; the choice is remembered per device', async () => {
    const { page, ctx } = await open(withMaps, { tall: true })
    await page.goto(withMaps.server.url + '/photos')
    await waitTiles(page, 9)
    expect(await radio(page, 'date').getAttribute('aria-checked')).toBe('true')
    expect(await shownNames(withMaps, page)).toEqual(DATE_ORDER)
    expect(await headers(page)).not.toContain(t('pl.no_location'))

    await radio(page, 'place').click()
    await page.locator('.ph-hdr.none').waitFor()
    await waitTiles(page, 9)
    expect(await shownNames(withMaps, page)).toEqual(PLACE_ORDER)
    const titles = await headers(page)
    // A country band, then its city, by number of photos; No Location last. Paris, Tokyo and Beijing come from the offline place data.
    expect(titles).toEqual(['France', expect.stringMatching(/^Paris/), 'Japan', expect.stringMatching(/^Tokyo/), 'China', expect.stringMatching(/^Beijing/), t('pl.no_location')])
    expect(await page.locator('.ph-hdr.none').textContent()).toContain(t('pl.no_location_hint'))
    expect(await page.locator('.ph-hdr.none').textContent()).toContain(t('photos.count.other', { n: 2 }))
    await shot(page, 'r099-by-place-light', 'R-099')

    await page.reload()
    await radio(page, 'place').waitFor()
    expect(await radio(page, 'place').getAttribute('aria-checked')).toBe('true')
    await waitTiles(page, 9)
    expect(await shownNames(withMaps, page)).toEqual(PLACE_ORDER)

    const other = await ctx.browser()!.newContext() // another device: nothing stored
    opened.push(other)
    expect((await other.request.post(withMaps.server.url + '/api/v1/auth/login', { data: { identifier: withMaps.alice.email, password: USER_PASSWORD } })).status()).toBe(200)
    const fresh = await other.newPage()
    await fresh.goto(withMaps.server.url + '/photos')
    expect(await radio(fresh, 'date').getAttribute('aria-checked')).toBe('true')

    await radio(page, 'date').click()
    await waitTiles(page, 9)
    expect(await shownNames(withMaps, page)).toEqual(DATE_ORDER)
    await page.reload()
    expect(await radio(page, 'date').getAttribute('aria-checked')).toBe('true')
  })

  test('selection and the lightbox walk the photos in the order shown by place', async () => {
    const { page } = await open(withMaps, { tall: true })
    await page.goto(withMaps.server.url + '/photos')
    await radio(page, 'place').click()
    await waitTiles(page, 9)
    await page.locator(`.ph[data-id="${withMaps.ids.get('tokyo-1.jpg')}"]`).click({ position: { x: 20, y: 20 }, modifiers: ['Shift'] })
    await page.locator(`.ph[data-id="${withMaps.ids.get('beijing-1.jpg')}"]`).click({ position: { x: 20, y: 20 }, modifiers: ['Shift'] })
    expect(await page.locator('.ph[aria-selected="true"]').count()).toBeGreaterThan(0)
    await page.keyboard.press('Escape')
    await page.locator(`.ph[data-id="${withMaps.ids.get('tokyo-2.jpg')}"]`).dblclick()
    const dialog = page.getByRole('dialog')
    await dialog.waitFor()
    await page.keyboard.press('ArrowRight')
    await page.waitForFunction((id) => new URLSearchParams(location.search).get('p') === id, withMaps.ids.get('beijing-1.jpg')!) // next in By Place: the China photo, not the next by date
    await page.waitForTimeout(600) // the slide animation of the first move must end: a key pressed during it is ignored (see plan/bugs-R-099.md)
    await page.keyboard.press('ArrowRight')
    await page.waitForFunction((id) => new URLSearchParams(location.search).get('p') === id, withMaps.ids.get('nogps-1.jpg')!)
  })

  test('a library where every photo has GPS has no No Location section', async () => {
    const { page } = await open(withMaps, { who: 'bob' })
    await page.goto(withMaps.server.url + '/photos')
    await radio(page, 'place').click()
    await waitTiles(page, 1)
    expect(await headers(page)).toEqual(['Australia', 'Sydney'])
    expect(await page.locator('.ph-hdr.none').count()).toBe(0)
  })

  test.each(LOCALES)('country names follow the interface language (%s)', async (locale) => {
    const { page } = await open(withMaps, { locale, tall: true })
    await page.goto(withMaps.server.url + '/photos')
    await radio(page, 'place', locale).click()
    await page.locator('.ph-hdr.none').waitFor()
    const country = new Intl.DisplayNames(BROWSER_LANG[locale], { type: 'region' }).of('FR')!
    expect((await headers(page))[0]).toBe(country)
    expect(await page.locator('.ph-hdr.none .t').textContent()).toBe(t('pl.no_location', undefined, locale))
  })
})

describe('Map', () => {
  test('no provider configured: the Map segment does not exist and no map is requested', async () => {
    const { page, external } = await open(noMaps)
    await page.goto(noMaps.server.url + '/photos')
    await radio(page, 'date').waitFor()
    expect(await page.getByRole('radiogroup', { name: t('view.label') }).getByRole('radio').allTextContents()).toEqual([t('view.date'), t('view.place')])
    await page.getByRole('radio', { name: t('view.map'), exact: true }).waitFor({ state: 'detached', timeout: 1000 })
    const config = await api(noMaps.server.url, '/maps/config', { token: noMaps.alice.token })
    expect(((await config.json()) as { data: { providers: unknown[] } }).data.providers).toEqual([])
    // The lightbox still shows the coordinates, with no map block.
    await page.locator(`.ph[data-id="${noMaps.ids.get('paris-1.jpg')}"]`).dblclick()
    await page.getByRole('dialog').waitFor()
    await page.keyboard.press('i')
    await page.locator('.mp-coords').waitFor()
    expect(await page.locator('.mp-mini').count()).toBe(0)
    expect(await page.locator('.mp-coords .num').textContent()).toMatch(/48\.8\d+.*N.*2\.3\d+.*E/)
    expect(external).toEqual([])
  })

  test('with a provider: Map exists, nothing is requested before Turn On, the privacy card says who loads the map; Not Now goes back', async () => {
    const { page, external } = await open(withMaps)
    await page.goto(withMaps.server.url + '/photos')
    await radio(page, 'map').waitFor()
    expect(await page.getByRole('radiogroup', { name: t('view.label') }).getByRole('radio').allTextContents()).toEqual([t('view.date'), t('view.place'), t('view.map')])
    await radio(page, 'map').click()
    await page.getByRole('heading', { name: t('map.intro_title') }).waitFor()
    expect(await page.locator('.mp-pv').textContent()).toBe(t('map.privacy', { provider: t('mapset.google') }))
    await page.waitForTimeout(500)
    expect(external).toEqual([]) // no provider request before the person turns the map on
    await shot(page, 'r099-map-intro-light', 'R-099')
    await page.getByRole('button', { name: t('map.not_now') }).click()
    expect(await radio(page, 'date').getAttribute('aria-checked')).toBe('true')
    await page.waitForTimeout(300)
    expect(external).toEqual([])
    expect(await page.evaluate(() => 'google' in window)).toBe(false)
  })

  test('Turn On loads the provider once, with the key; pins show every geotagged photo; the Map is remembered across a reload, at the same position and zoom', async () => {
    const { page, external } = await open(withMaps)
    await openMap(page, withMaps)
    expect(external).toEqual([expect.stringMatching(/^https:\/\/maps\.googleapis\.com\/maps\/api\/js\?key=FAKE_BROWSER_KEY&.*language=en/)])
    expect(await pinCounts(page)).toSatisfy((counts: number[]) => counts.reduce((a, b) => a + b, 0) === 7 && counts.includes(4))
    expect(await page.locator('.mp-chip.noloc').textContent()).toBe(t('map.noloc.other', { n: 2 }))
    expect((await fakeLog(page)).created).toEqual([{ scheme: 'LIGHT', zoom: expect.any(Number), interactive: true }])
    await shot(page, 'r099-map-light', 'R-099')
    await zoomIn(page)
    await zoomIn(page)
    await dragMap(page, -120)
    await page.waitForTimeout(400) // the camera is remembered once the map has settled
    const seen = await page.evaluate(() => localStorage.getItem('photos.map'))
    await page.reload()
    // The Map opens by itself, in the same place: no grid first, and the map is created at the remembered zoom.
    await page.locator('.mp-wrap').waitFor()
    await page.locator('.mp-chip.loading').waitFor({ state: 'detached' })
    expect(await radio(page, 'map').getAttribute('aria-checked')).toBe('true')
    const created = (await fakeLog(page)).created
    expect(created).toHaveLength(1)
    const saved = JSON.parse(seen!) as { zoom: number }
    expect(created[0].zoom).toBe(saved.zoom)
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('photos.map')!).zoom)).toBe(saved.zoom)
    // Leaving for a grid is remembered too.
    await radio(page, 'date').click()
    await page.reload()
    await radio(page, 'date').waitFor()
    expect(await radio(page, 'date').getAttribute('aria-checked')).toBe('true')
    expect(await page.locator('.mp-view').count()).toBe(0)
  })

  test('a remembered Map opens By Date on a box without a map provider', async () => {
    const { page } = await open(noMaps)
    await page.goto(noMaps.server.url + '/photos')
    await page.evaluate(() => localStorage.setItem('photos.view', 'map'))
    await page.reload()
    await radio(page, 'date').waitFor()
    expect(await radio(page, 'date').getAttribute('aria-checked')).toBe('true')
    expect(await page.locator('.mp-view').count()).toBe(0)
  })

  test('the map follows the colour scheme and the UI language', async () => {
    const { page, external } = await open(withMaps, { scheme: 'dark', locale: 'zh-Hant' })
    await page.goto(withMaps.server.url + '/photos')
    await radio(page, 'map', 'zh-Hant').click()
    await page.getByRole('button', { name: t('map.turn_on', undefined, 'zh-Hant') }).click()
    await mapReady(page)
    expect((await fakeLog(page)).created[0].scheme).toBe('DARK')
    expect(external[0]).toContain('language=zh-TW')
    await shot(page, 'r099-map-dark-hant', 'R-099')
  })

  test('the lightbox info panel shows a small map for a geotagged photo only', async () => {
    const { page } = await open(withMaps, { tall: true })
    await page.goto(withMaps.server.url + '/photos')
    await radio(page, 'map').waitFor()
    await waitTiles(page, 9)
    await page.locator(`.ph[data-id="${withMaps.ids.get('beijing-1.jpg')}"]`).dblclick()
    await page.getByRole('dialog').waitFor()
    await page.keyboard.press('i')
    await page.getByText(t('lb.show_on_map')).waitFor() // map switched off on this device: a card, no tiles
    expect(await page.evaluate(() => 'google' in window)).toBe(false)
    await page.keyboard.press('Escape')
    if (await page.getByRole('dialog').count()) await page.keyboard.press('Escape') // the first Esc may close the info panel
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    await page.locator(`.ph[data-id="${withMaps.ids.get('nogps-1.jpg')}"]`).dblclick()
    await page.getByRole('dialog').waitFor()
    await page.keyboard.press('i')
    await page.locator('.lb-info').waitFor()
    expect(await page.locator('.mp-place').count()).toBe(0)
  })

  test('the GCJ-02 pair is set for the Beijing photo and only for it', async () => {
    const points = await mapPoints(withMaps.server, withMaps.alice)
    const byId = new Map(points.map((p) => [p.id, p.gps]))
    const beijing = byId.get(withMaps.ids.get('beijing-1.jpg')!)!
    expect(beijing.gcj02_latitude).not.toBeNull()
    expect(Math.abs(beijing.gcj02_latitude! - beijing.latitude)).toBeGreaterThan(0.0005)
    expect(Math.abs(beijing.gcj02_latitude! - beijing.latitude)).toBeLessThan(0.01)
    expect(Math.abs(beijing.gcj02_longitude! - beijing.longitude)).toBeLessThan(0.01)
    for (const name of ['paris-1.jpg', 'tokyo-1.jpg']) expect(byId.get(withMaps.ids.get(name)!)!.gcj02_latitude).toBeNull()
  })
})

const card = (page: Page, locale: Locale = 'en') => page.getByRole('dialog', { name: t('card.label', undefined, locale) })
const pinOfPhoto = (page: Page, site: Site, name: string) => pins(page).filter({ has: page.locator(`.mp-th[style*="${site.ids.get(name)}"]`) })
const directionsOf = (page: Page, locale: Locale = 'en') => card(page, locale).getByRole('link', { name: t('card.directions', undefined, locale) })
const query = (href: string) => new URL(href).searchParams

describe('place card', () => {
  test('Directions: Google has the destination and no origin parameter; nothing is requested before the click', async () => {
    const { page, external } = await open(withMaps)
    await openMap(page, withMaps)
    const before = external.length
    await pins(page).filter({ has: page.locator('.mp-bdg', { hasText: /^4$/ }) }).click()
    const link = directionsOf(page)
    await link.waitFor()
    const href = (await link.getAttribute('href'))!
    const url = new URL(href)
    expect(url.origin + url.pathname).toBe('https://www.google.com/maps/dir/')
    expect(url.searchParams.get('api')).toBe('1')
    expect(url.searchParams.get('destination')).toMatch(/^48\.85\d+,2\.35\d+$/) // Paris is outside China: the WGS-84 position
    expect([...url.searchParams.keys()].sort()).toEqual(['api', 'destination']) // no origin: the provider uses where the person is
    expect(await link.getAttribute('target')).toBe('_blank')
    expect(await link.getAttribute('rel')).toContain('noopener')
    expect(await card(page).getByText(t('card.dir_provider', { provider: t('mapset.google') })).count()).toBe(1)
    expect(external.slice(before).every((u) => !u.includes('google.com/maps/dir'))).toBe(true)
  })

  test('Directions: Google also uses the shifted position inside mainland China', async () => {
    const { page } = await open(withMaps)
    await openMap(page, withMaps)
    await pinOfPhoto(page, withMaps, 'beijing-1.jpg').click()
    const to = query((await directionsOf(page).getAttribute('href'))!).get('destination')!.split(',').map(Number)
    const gps = (await mapPoints(withMaps.server, withMaps.alice)).find((p) => p.id === withMaps.ids.get('beijing-1.jpg'))!.gps
    expect(Math.abs(to[0] - gps.latitude)).toBeGreaterThan(0.0005)
    expect(Math.abs(to[0] - gps.gcj02_latitude!)).toBeLessThan(0.0005)
    expect(Math.abs(to[1] - gps.gcj02_longitude!)).toBeLessThan(0.0005)
  })

  test('Directions: AMap shifts a Beijing photo to GCJ-02 and leaves a Taipei photo alone', async () => {
    const { page } = await open(amap, { locale: 'zh-Hans' })
    await page.goto(amap.server.url + '/photos')
    await radio(page, 'map', 'zh-Hans').click()
    await page.getByRole('button', { name: t('map.turn_on', undefined, 'zh-Hans') }).click()
    await mapReady(page)
    const points = await mapPoints(amap.server, amap.alice)
    const gpsOf = (name: string) => points.find((p) => p.id === amap.ids.get(name))!.gps

    await pinOfPhoto(page, amap, 'beijing-a.jpg').click()
    const beijing = (await directionsOf(page, 'zh-Hans').getAttribute('href'))!
    expect(beijing).toMatch(/^https:\/\/uri\.amap\.com\/navigation\?to=/)
    const [lng, lat] = beijing.split('to=')[1].split('&')[0].split(',').map(Number)
    const b = gpsOf('beijing-a.jpg')
    expect(Math.abs(lat - b.latitude)).toBeGreaterThan(0.0005) // shifted
    expect(Math.abs(lat - b.gcj02_latitude!)).toBeLessThan(0.0005)
    expect(Math.abs(lng - b.gcj02_longitude!)).toBeLessThan(0.0005)
    expect(query(beijing).get('coordinate')).toBe('gaode')
    expect(beijing).not.toMatch(/[?&]from=/) // no start: AMap uses where the person is
    await card(page, 'zh-Hans').getByText(t('card.dir_provider', { provider: t('mapset.amap', undefined, 'zh-Hans') }, 'zh-Hans')).waitFor()
    await shot(page, 'desktop-amap-card-hans', 'R-099-card')

    await page.keyboard.press('Escape')
    await card(page, 'zh-Hans').waitFor({ state: 'detached' })
    await pinOfPhoto(page, amap, 'taipei-a.jpg').click()
    const taipei = (await directionsOf(page, 'zh-Hans').getAttribute('href'))!
    const [tlng, tlat] = taipei.split('to=')[1].split('&')[0].split(',').map(Number)
    const tp = gpsOf('taipei-a.jpg')
    expect(tp.gcj02_latitude).toBeNull()
    expect(tlat).toBeCloseTo(tp.latitude, 5)
    expect(tlng).toBeCloseTo(tp.longitude, 5)
  })

  test('Esc keeps working down the lightbox layers: card, then info panel, then the lightbox (BUG-2 in plan/bugs-R-099.md)', async () => {
    const { page } = await open(withMaps, { who: 'carol', tall: true })
    await page.goto(withMaps.server.url + '/photos')
    await waitTiles(page, 13)
    await page.locator(`.ph[data-id="${withMaps.ids.get('london-13.jpg')}"]`).dblclick()
    const viewer = page.getByRole('dialog').first()
    await viewer.waitFor()
    await page.keyboard.press('i')
    await page.locator('.mp-nmb').click()
    await card(page).waitFor()
    await page.keyboard.press('Escape')
    await card(page).waitFor({ state: 'detached' })
    await page.keyboard.press('Escape')
    await page.locator('.lb-info').waitFor({ state: 'detached' })
    await page.keyboard.press('Escape')
    await viewer.waitFor({ state: 'detached' })
  })

  test('a photo in the lightbox card moves the lightbox to that photo', async () => {
    const { page } = await open(withMaps, { who: 'carol', tall: true })
    await page.goto(withMaps.server.url + '/photos')
    await waitTiles(page, 13)
    await page.locator(`.ph[data-id="${withMaps.ids.get('london-13.jpg')}"]`).dblclick()
    await page.getByRole('dialog').first().waitFor()
    await page.keyboard.press('i')
    await page.locator('.mp-nmb').click()
    await card(page).waitFor()
    await card(page).getByRole('listitem').nth(3).click()
    await card(page).waitFor({ state: 'detached' })
    await page.waitForFunction((id) => new URLSearchParams(location.search).get('p') !== id, withMaps.ids.get('london-13.jpg')!)
    await page.getByRole('dialog').first().waitFor()
  })
})

/** The tests use a tall window so every tile is drawn; the picture is taken in a normal desktop window. */
async function shotDesktop(page: Page, name: string): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 800 })
  await shot(page, name, 'R-099-split')
}
const tiles = (page: Page) => page.locator('.ag-t[role="option"]')
const tileOf = (page: Page, site: Site, name: string) => page.locator(`.ag-t[data-id="${site.ids.get(name)}"]`)
const pinCount = (page: Page, cls: string) => page.locator(`.mp-pins .mp-pin.${cls}`).count()
const barCount = (page: Page) => page.locator('.sp-sel .sp-count')
/** The file names in the order the area grid shows them (top to bottom, left to right). */
async function areaNames(site: Site, page: Page): Promise<string[]> {
  const byId = new Map([...site.ids].map(([name, id]) => [id, name]))
  const ids = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.ag-t[role="option"]')].sort((a, b) => a.offsetTop - b.offsetTop || a.offsetLeft - b.offsetLeft).map((e) => e.dataset.id!),
  )
  return ids.map((id) => byId.get(id)!)
}
/** The grid follows the map once it has stopped, so the names are polled until they are the expected ones. */
async function gridIs(site: Site, page: Page, expected: string[]): Promise<void> {
  let seen: string[] = []
  for (let tries = 0; tries < 100; tries++) {
    seen = await areaNames(site, page)
    if (JSON.stringify(seen) === JSON.stringify(expected)) return
    await page.waitForTimeout(100)
  }
  expect(seen).toEqual(expected)
}
const inArea = (n: number) => t(n === 1 ? 'split.in_area.one' : 'split.in_area.other', { n })
const selectedText = (n: number) => t(n === 1 ? 'photos.selected.one' : 'photos.selected.other', { n })
/** The bar after Select All in This Area: the count, then the area as the group. */
const areaSelectedText = (n: number) => t('sel.in_group', { count: selectedText(n), group: t('split.this_area') })
const zoomIn = (page: Page) => page.getByRole('button', { name: t('map.zoom_in'), exact: true }).click()
/** Drags the map as a finger or mouse would; the fake SDK pans while the pointer moves. */
async function dragMap(page: Page, dx: number): Promise<void> {
  const box = (await page.locator('.mp-wrap').boundingBox())!
  const y = box.y + 40
  const x = box.x + box.width / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx / 2, y, { steps: 5 })
  await page.mouse.move(x + dx, y, { steps: 5 })
  await page.mouse.up()
}

/** A box dragged from the empty space right of paris-3 up over paris-2 (each day has its own row): selects the two. */
async function boxSelect(page: Page): Promise<void> {
  const a = (await tileOf(page, withMaps, 'paris-2.jpg').boundingBox())!
  const b = (await tileOf(page, withMaps, 'paris-3.jpg').boundingBox())!
  expect(b.y).toBeGreaterThan(a.y)
  const pane = (await page.locator('.ag-scroll').boundingBox())!
  const from = { x: b.x + b.width + 8, y: b.y + b.height - 4 }
  expect(from.x).toBeLessThan(pane.x + pane.width - 20)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(a.x + 6, a.y + 6, { steps: 8 })
  await page.mouse.up()
  expect(await page.locator('.ag-t[aria-selected="true"]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.id))).toEqual(
    expect.arrayContaining([withMaps.ids.get('paris-2.jpg')!, withMaps.ids.get('paris-3.jpg')!]),
  )
}

describe('Map split view, desktop (map and photo grid side by side)', () => {
  test('the grid shows the photos of the visible area, newest first, and follows zoom and pan', async () => {
    const { page } = await open(withMaps, { tall: true })
    await openMap(page, withMaps)
    expect(await page.locator('.sp.wide').count()).toBe(1)
    const mapBox = (await page.locator('.sp-map').boundingBox())!
    const gridBox = (await page.locator('.sp-pane').boundingBox())!
    expect(gridBox.x).toBeGreaterThanOrEqual(mapBox.x + mapBox.width - 1) // side by side: the grid is right of the map
    expect(Math.abs(gridBox.y - mapBox.y)).toBeLessThan(80)
    await gridIs(withMaps, page, AREA_ORDER) // the whole map in view: every photo with a position; the two without GPS are not in it
    expect(await page.locator('.sp-count').first().textContent()).toBe(inArea(AREA_ORDER.length))
    await shotDesktop(page, 'desktop-light-all')

    // Zoom to the Paris pin (a double click): the four Paris photos, newest first; the other pins are out of the map.
    await pinOfPhoto(page, withMaps, 'paris-2.jpg').dblclick()
    await gridIs(withMaps, page, ['paris-2.jpg', 'paris-3.jpg', 'paris-1.jpg', 'paris-4.jpg'])
    expect(await page.locator('.sp-count').first().textContent()).toBe(inArea(4))
    expect(await pinOfPhoto(page, withMaps, 'tokyo-1.jpg').count()).toBe(0)

    // Show All Photos: back to every photo.
    await page.getByRole('button', { name: t('map.fit'), exact: true }).click()
    await gridIs(withMaps, page, AREA_ORDER)
    await pinOfPhoto(page, withMaps, 'paris-2.jpg').dblclick()
    await gridIs(withMaps, page, ['paris-2.jpg', 'paris-3.jpg', 'paris-1.jpg', 'paris-4.jpg'])
    await shotDesktop(page, 'desktop-light-zoomed')
  })

  test('panning the map changes the grid', async () => {
    const { page } = await open(withMaps, { who: 'frank' })
    await openMap(page, withMaps)
    await gridIs(withMaps, page, ['row-4.jpg', 'row-3.jpg', 'row-2.jpg', 'row-1.jpg'])
    await zoomIn(page)
    await zoomIn(page)
    await gridIs(withMaps, page, ['row-3.jpg', 'row-2.jpg']) // zoomed in on the middle: the two middle photos
    await dragMap(page, -300) // dragging the map left moves the camera east
    await gridIs(withMaps, page, ['row-3.jpg'])
    await dragMap(page, 600)
    await gridIs(withMaps, page, ['row-2.jpg'])
    await dragMap(page, -900)
    await gridIs(withMaps, page, ['row-4.jpg'])
    expect(await page.locator('.sp-count').first().textContent()).toBe(inArea(1))
  })

  test('a pin or a cluster scrolls the grid to its photos and highlights them; a second click closes the card and the highlight', async () => {
    const { page } = await open(withMaps, { who: 'dana' })
    await openMap(page, withMaps)
    await tiles(page).first().waitFor()
    const scroller = page.locator('.ag-scroll')
    expect(await scroller.evaluate((e) => e.scrollTop)).toBe(0)
    expect(await tileOf(page, withMaps, 'oslo-3.jpg').count()).toBe(0) // below the fold: 23 photos in a pane 800 px high
    expect(await page.locator('.ag-t.lit').count()).toBe(0)

    await pinOfPhoto(page, withMaps, 'oslo-3.jpg').click()
    await tileOf(page, withMaps, 'oslo-3.jpg').waitFor()
    expect(await scroller.evaluate((e) => e.scrollTop)).toBeGreaterThan(0)
    const lit = await page.locator('.ag-t.lit').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.id))
    expect(lit.sort()).toEqual(['oslo-1.jpg', 'oslo-2.jpg', 'oslo-3.jpg'].map((n) => withMaps.ids.get(n)).sort())
    expect(await pinOfPhoto(page, withMaps, 'oslo-3.jpg').getAttribute('aria-pressed')).toBe('true')
    const inView = await tileOf(page, withMaps, 'oslo-3.jpg').evaluate((e) => {
      const r = e.getBoundingClientRect()
      const c = e.closest('.ag-scroll')!.getBoundingClientRect()
      return r.top >= c.top - 1 && r.bottom <= c.bottom + 1
    })
    expect(inView).toBe(true)
    await shot(page, 'desktop-light-pin-open', 'R-099-split')

    // The Rome cluster: the grid scrolls back to the top and lights the Rome photos only.
    await pinOfPhoto(page, withMaps, 'rome-20.jpg').click()
    await tileOf(page, withMaps, 'rome-20.jpg').waitFor()
    await page.waitForFunction(() => document.querySelector('.ag-scroll')!.scrollTop === 0)
    const romeLit = await page.locator('.ag-t.lit').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.id!))
    const romeIds = new Set(Array.from({ length: 20 }, (_, i) => withMaps.ids.get(`rome-${i + 1}.jpg`)!))
    expect(romeLit.length).toBeGreaterThan(0)
    expect(romeLit.every((id) => romeIds.has(id))).toBe(true)

    // The same pin again closes the place: nothing is lit.
    await pinOfPhoto(page, withMaps, 'rome-20.jpg').click()
    await page.waitForFunction(() => document.querySelectorAll('.ag-t.lit').length === 0)
    expect(await pinOfPhoto(page, withMaps, 'rome-20.jpg').getAttribute('aria-pressed')).toBe('false')
  })

  test('hovering and selecting photos in the grid highlights their pins', async () => {
    const { page } = await open(withMaps, { tall: true })
    await openMap(page, withMaps)
    await gridIs(withMaps, page, AREA_ORDER)
    expect(await pinCount(page, 'hot')).toBe(0)
    await tileOf(page, withMaps, 'tokyo-1.jpg').hover()
    await page.waitForFunction(() => document.querySelectorAll('.mp-pin.hot').length === 1)
    expect(await pinOfPhoto(page, withMaps, 'tokyo-1.jpg').getAttribute('class')).toContain('hot')
    await tileOf(page, withMaps, 'paris-3.jpg').hover()
    await page.waitForFunction(() => document.querySelectorAll('.mp-pin.hot').length === 1)
    expect(await pinOfPhoto(page, withMaps, 'paris-2.jpg').getAttribute('class')).toContain('hot') // the Paris cluster holds paris-3
    expect(await pinOfPhoto(page, withMaps, 'tokyo-1.jpg').getAttribute('class')).not.toContain('hot')
    await page.mouse.move(5, 5)
    await page.waitForFunction(() => document.querySelectorAll('.mp-pin.hot').length === 0)

    // Selection: the tick selects, a Cmd/Ctrl-click adds, Shift extends over the order of the grid; the pins count their selected photos.
    await tileOf(page, withMaps, 'paris-1.jpg').locator('.tk').click() // the tick selects; a plain click would open the photo
    expect(await barCount(page).textContent()).toBe(selectedText(1))
    const paris = pinOfPhoto(page, withMaps, 'paris-2.jpg')
    expect(await paris.getAttribute('class')).toContain('sel')
    expect(await paris.locator('.mp-bdg').textContent()).toBe('1')
    await tileOf(page, withMaps, 'paris-3.jpg').click({ modifiers: ['ControlOrMeta'] })
    expect(await paris.locator('.mp-bdg').textContent()).toBe('2')
    await tileOf(page, withMaps, 'tokyo-2.jpg').click({ modifiers: ['Shift'] }) // from paris-3 (the anchor, 3rd) to tokyo-2 (6th): paris-1 is selected already, paris-4 and tokyo-2 join
    expect(await barCount(page).textContent()).toBe(selectedText(4))
    expect(await paris.locator('.mp-bdg').textContent()).toBe('3')
    expect(await pinOfPhoto(page, withMaps, 'tokyo-1.jpg').getAttribute('class')).toContain('sel')
    expect(await pinCount(page, 'sel')).toBe(2)
    await shotDesktop(page, 'desktop-light-selected')
    // Esc clears the selection and the pin marks.
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => document.querySelectorAll('.mp-pin.sel').length === 0 && document.querySelectorAll('.ag-t.on').length === 0)
  })

  test('Select All in This Area selects exactly the area; photos outside the area stay selected and are counted', async () => {
    const { page } = await open(withMaps, { who: 'frank' })
    await openMap(page, withMaps)
    await zoomIn(page)
    await zoomIn(page)
    await gridIs(withMaps, page, ['row-3.jpg', 'row-2.jpg'])
    await page.getByRole('button', { name: t('split.select_area') }).click()
    expect(await barCount(page).textContent()).toBe(areaSelectedText(2))
    expect(await page.locator('.ag-t[aria-selected="true"]').count()).toBe(2)
    expect(await page.getByRole('button', { name: t('split.select_area') }).count()).toBe(0) // everything in the area is selected
    expect(await page.locator('.sp-note').count()).toBe(0)

    // Pan east: the two selected photos are outside the area, still selected and counted; Select All adds the one in this area.
    await dragMap(page, -900)
    await gridIs(withMaps, page, ['row-4.jpg'])
    expect(await barCount(page).textContent()).toBe(selectedText(2))
    expect(await page.locator('.sp-note').textContent()).toContain(t('split.outside.other', { n: 2 }))
    expect(await page.locator('.ag-t[aria-selected="true"]').count()).toBe(0)
    await page.locator('.sp-note').getByRole('button', { name: t('split.select_area') }).click()
    expect(await barCount(page).textContent()).toBe(areaSelectedText(3))
    expect(await page.locator('.ag-t[aria-selected="true"]').count()).toBe(1)
    expect(await page.locator('.sp-note').textContent()).toContain(t('split.outside.other', { n: 2 })) // the two from before are still outside
    expect(await page.locator('.sp-note').getByRole('button', { name: t('split.select_area') }).count()).toBe(0) // and everything in this area is selected

    // A click on the map keeps the selection and moves nothing; the note's button then fits every selected photo (the three of them).
    const zoomBefore = await lastZoom(page)
    await page.locator('.mp-wrap').click({ position: { x: 30, y: 200 } })
    await page.waitForTimeout(400)
    expect(await barCount(page).textContent()).toBe(areaSelectedText(3))
    expect(await lastZoom(page)).toBe(zoomBefore)
    await page.locator('.sp-note').getByRole('button', { name: t('split.outside.other', { n: 2 }) }).click()
    await gridIs(withMaps, page, ['row-4.jpg', 'row-3.jpg', 'row-2.jpg', 'row-1.jpg']) // the fit is a whole zoom level: row-1 comes into view too
    expect(await page.locator('.sp-note').textContent()).not.toContain(t('split.outside.other', { n: 2 })) // all selected photos are in view now
    expect(await barCount(page).textContent()).toBe(selectedText(3))
    const fitted = await lastZoom(page)
    await page.waitForTimeout(500)
    expect(await lastZoom(page)).toBe(fitted) // and the map stays where it is
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => document.querySelectorAll('.sp-sel').length === 0)

    // The whole map in view: Select All takes all four.
    await page.getByRole('button', { name: t('map.fit'), exact: true }).click()
    await gridIs(withMaps, page, ['row-4.jpg', 'row-3.jpg', 'row-2.jpg', 'row-1.jpg'])
    await page.getByRole('button', { name: t('split.select_area') }).click()
    expect(await barCount(page).textContent()).toBe(areaSelectedText(4))
  })

  test('the normal selection tools work in the grid: Cmd/Ctrl+A, the drag box, and a click opens the lightbox in the grid order', async () => {
    const { page } = await open(withMaps, { tall: true })
    await openMap(page, withMaps)
    await gridIs(withMaps, page, AREA_ORDER)
    await tileOf(page, withMaps, 'paris-3.jpg').focus()
    await page.keyboard.press('ControlOrMeta+a')
    expect(await barCount(page).textContent()).toBe(areaSelectedText(AREA_ORDER.length))
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => document.querySelectorAll('.sp-sel').length === 0)

    await boxSelect(page)
    await page.getByRole('button', { name: t('photos.deselect'), exact: true }).click()
    await page.waitForFunction(() => document.querySelectorAll('.sp-sel').length === 0)

    await tileOf(page, withMaps, 'paris-3.jpg').click() // a plain click opens the photo
    await page.getByRole('dialog').waitFor()
    await page.waitForFunction((id) => new URLSearchParams(location.search).get('p') === id, withMaps.ids.get('paris-3.jpg')!)
    await page.keyboard.press('ArrowRight')
    await page.waitForFunction((id) => new URLSearchParams(location.search).get('p') === id, withMaps.ids.get('paris-1.jpg')!) // next in the grid, not the next by date
  })

  test('Esc clears the selection after a drag box (BUG-4 in plan/bugs-R-099.md)', async () => {
    const { page } = await open(withMaps, { tall: true })
    await openMap(page, withMaps)
    await gridIs(withMaps, page, AREA_ORDER)
    await boxSelect(page)
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => document.querySelectorAll('.sp-sel').length === 0 && document.querySelectorAll('.ag-t.on').length === 0, undefined, { timeout: 3000 })
  })

  test('actions: Share needs one photo; Move to Trash takes the selection out of the grid and the pins, Undo brings it back', async () => {
    const { page } = await open(withMaps, { who: 'erin', tall: true, scheme: 'dark' })
    await openMap(page, withMaps)
    await gridIs(withMaps, page, ['madrid-3.jpg', 'madrid-2.jpg', 'madrid-1.jpg'])
    await tileOf(page, withMaps, 'madrid-3.jpg').locator('.tk').click()
    const bar = page.locator('.sp-sel')
    expect(await bar.getByRole('button', { name: t('share.action') }).isEnabled()).toBe(true)
    expect(await bar.getByRole('button', { name: t('al.add_to') }).isEnabled()).toBe(true)
    expect(await bar.getByRole('button', { name: t('download.action') }).isEnabled()).toBe(true)
    await tileOf(page, withMaps, 'madrid-2.jpg').click({ modifiers: ['ControlOrMeta'] })
    expect(await bar.getByRole('button', { name: t('share.action') }).isDisabled()).toBe(true)
    await shotDesktop(page, 'desktop-dark-selected')

    await bar.getByRole('button', { name: t('photos.trash') }).click()
    await page.getByText(t('photos.trashed.other', { n: 2 })).waitFor()
    await gridIs(withMaps, page, ['madrid-1.jpg'])
    expect((await mapPoints(withMaps.server, withMaps.people.erin!)).map((p) => p.id)).toEqual([withMaps.ids.get('madrid-1.jpg')!])
    const trash = await api(withMaps.server.url, '/trash', { token: withMaps.people.erin!.token })
    expect(await trash.text()).toContain('madrid-3.jpg')
    expect(await page.locator('.sp-sel').count()).toBe(0)

    await page.getByRole('button', { name: t('files.undo') }).click()
    await gridIs(withMaps, page, ['madrid-3.jpg', 'madrid-2.jpg', 'madrid-1.jpg'])
    expect((await mapPoints(withMaps.server, withMaps.people.erin!)).length).toBe(3)
    expect(await barCount(page).textContent()).toBe(selectedText(2)) // the restored photos are selected again
  })

  test('a map without photos in the area says so and Show All Photos brings them back', async () => {
    const { page } = await open(withMaps, { who: 'frank' })
    await openMap(page, withMaps)
    await gridIs(withMaps, page, ['row-4.jpg', 'row-3.jpg', 'row-2.jpg', 'row-1.jpg'])
    for (let i = 0; i < 3; i++) await zoomIn(page) // street level between the photos: none in view
    await page.getByRole('heading', { name: t('split.empty_title') }).waitFor()
    await page.locator('.sp-grid').getByRole('button', { name: t('map.fit') }).click()
    await gridIs(withMaps, page, ['row-4.jpg', 'row-3.jpg', 'row-2.jpg', 'row-1.jpg'])
  })

  test('another account sees none of these photos in the grid', async () => {
    const { page } = await open(withMaps, { who: 'bob' })
    await openMap(page, withMaps)
    await gridIs(withMaps, page, ['sydney-bob.jpg'])
  })
})

describe('Map split view, phone (map on top, draggable photo sheet)', () => {
  const sheet = (page: Page) => page.locator('.sp-sheet')
  const snapOf = (page: Page) => page.locator('.sp-grab').getAttribute('aria-valuenow')
  async function dragSheet(page: Page, dy: number): Promise<void> {
    // From the middle of the handle, in small steps: a mouse (unlike a finger) is only followed while it is over the handle until the drag has started.
    const box = (await page.locator('.sp-handle').boundingBox())!
    const x = box.x + box.width - 30
    const y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y + dy, { steps: Math.ceil(Math.abs(dy) / 6) })
    await page.mouse.up()
  }

  test('map on top, the sheet below at half height with the area count; dragging the handle moves it between collapsed, half and full', async () => {
    const { page } = await open(withMaps, { phone: true })
    await openMap(page, withMaps)
    expect(await page.locator('.sp.narrow').count()).toBe(1)
    expect(await page.locator('.sp-div').count()).toBe(0)
    await page.waitForFunction((text) => document.querySelector('.sp-count')?.textContent === text, inArea(AREA_ORDER.length))
    const shown = await areaNames(withMaps, page) // what fits in the half sheet is the newest of the area
    expect(shown.length).toBeGreaterThan(0)
    expect(shown).toEqual(AREA_ORDER.slice(0, shown.length))
    const map = (await page.locator('.sp-map').boundingBox())!
    const half = (await sheet(page).boundingBox())!
    expect(half.y).toBeGreaterThan(map.y + 100) // the sheet starts below the top of the map
    expect(half.y + half.height).toBeGreaterThan(map.y + map.height - 2) // and reaches the bottom
    expect(Math.abs(half.height / (map.height || 1))).toBeGreaterThan(0.3)
    expect(await snapOf(page)).toBe('1')
    await shot(page, 'phone-light-half', 'R-099-split')

    await dragSheet(page, -(half.y - map.y)) // up to the top
    await page.waitForFunction(() => document.querySelector('.sp-grab')!.getAttribute('aria-valuenow') === '2')
    const full = (await sheet(page).boundingBox())!
    expect(full.height).toBeGreaterThan(half.height + 100)

    await dragSheet(page, 700) // all the way down
    await page.waitForFunction(() => document.querySelector('.sp-grab')!.getAttribute('aria-valuenow') === '0')
    const collapsed = (await sheet(page).boundingBox())!
    expect(collapsed.height).toBeLessThan(half.height - 100)
    expect(collapsed.height).toBeGreaterThan(40) // the count stays visible
    await shot(page, 'phone-light-collapsed', 'R-099-split')

    // The slider works from the keyboard and a tap on the handle cycles.
    await page.locator('.sp-grab').focus()
    await page.keyboard.press('ArrowUp')
    expect(await snapOf(page)).toBe('1')
    await page.keyboard.press('ArrowUp')
    expect(await snapOf(page)).toBe('2')
    await shot(page, 'phone-light-full', 'R-099-split')
  })

  test('the sheet at full height keeps the photos of the area (BUG-5 in plan/bugs-R-099.md)', async () => {
    const { page } = await open(withMaps, { phone: true })
    await openMap(page, withMaps)
    await page.waitForFunction((text) => document.querySelector('.sp-count')?.textContent === text, inArea(AREA_ORDER.length))
    await dragSheet(page, -400)
    await page.waitForFunction(() => document.querySelector('.sp-grab')!.getAttribute('aria-valuenow') === '2')
    await page.waitForTimeout(800)
    expect(await page.locator('.sp-count').first().textContent()).toBe(inArea(AREA_ORDER.length))
    expect((await areaNames(withMaps, page)).length).toBeGreaterThan(0)
  })

  test('a pin tap opens the place, scrolls the sheet to its photos and highlights them', async () => {
    const { page } = await open(withMaps, { who: 'dana', phone: true })
    await openMap(page, withMaps)
    await tiles(page).first().waitFor()
    expect(await tileOf(page, withMaps, 'oslo-3.jpg').count()).toBe(0)
    await pinOfPhoto(page, withMaps, 'oslo-3.jpg').click()
    await tileOf(page, withMaps, 'oslo-3.jpg').waitFor()
    expect(await page.locator('.ag-t.lit').count()).toBeGreaterThan(0)
    expect(await pinOfPhoto(page, withMaps, 'oslo-3.jpg').getAttribute('aria-pressed')).toBe('true')
    await page.waitForFunction((id) => {
      const r = document.querySelector(`.ag-t[data-id="${id}"]`)!.getBoundingClientRect()
      const s = document.querySelector('.sp-sheet')!.getBoundingClientRect()
      return r.top >= s.top && r.bottom <= s.bottom + 1 // the smooth scroll has ended with the photo inside the sheet
    }, withMaps.ids.get('oslo-3.jpg')!)
    await shot(page, 'phone-light-pin-open', 'R-099-split')
  })

  test('the grid follows the map on a phone: zooming to a pin changes the sheet; Select, Select All and Move to Trash work', async () => {
    const { page } = await open(withMaps, { who: 'erin', phone: true })
    await openMap(page, withMaps)
    await gridIs(withMaps, page, ['madrid-3.jpg', 'madrid-2.jpg', 'madrid-1.jpg'])
    expect(await page.getByRole('button', { name: t('split.select_all'), exact: true }).count()).toBe(1)
    await page.getByRole('button', { name: t('photos.select'), exact: true }).click() // touch: ticks show before anything is selected
    await tileOf(page, withMaps, 'madrid-2.jpg').click()
    expect(await barCount(page).textContent()).toBe(selectedText(1))
    expect(await pinOfPhoto(page, withMaps, 'madrid-3.jpg').getAttribute('class')).toContain('sel')
    await page.locator('.sp-note').getByRole('button', { name: t('split.select_area') }).click()
    expect(await barCount(page).textContent()).toBe(areaSelectedText(3))
    await tileOf(page, withMaps, 'madrid-1.jpg').click() // a tap toggles while selecting
    expect(await barCount(page).textContent()).toBe(selectedText(2))
    await shot(page, 'phone-light-selected', 'R-099-split')
    await page.locator('.sp-acts').getByRole('button', { name: t('photos.trash') }).click()
    await page.getByText(t('photos.trashed.other', { n: 2 })).waitFor()
    await gridIs(withMaps, page, ['madrid-1.jpg'])
    expect((await mapPoints(withMaps.server, withMaps.people.erin!)).map((p) => p.id)).toEqual([withMaps.ids.get('madrid-1.jpg')!])
    await page.getByRole('button', { name: t('files.undo') }).click()
    await gridIs(withMaps, page, ['madrid-3.jpg', 'madrid-2.jpg', 'madrid-1.jpg'])
    expect((await mapPoints(withMaps.server, withMaps.people.erin!)).length).toBe(3)
  })

  test('R-105: press and hold selects a photo of the grid, sliding selects the ones passed and back, the sheet and the map stay; a hold on a selected photo slides to deselect', async () => {
    const { page } = await open(withMaps, { who: 'dana', phone: true })
    await openMap(page, withMaps)
    await tiles(page).first().waitFor()
    await page.locator('.sp-count').first().click() // the sheet at Full: room for several rows between the edges
    await page.waitForFunction(() => document.querySelector('.sp-sheet')!.classList.contains('full'))
    await page.waitForTimeout(500)
    const sheet = (await page.locator('.sp-sheet').boundingBox())!
    const moves = (await fakeLog(page)).cameras.length
    const cdp = await page.context().newCDPSession(page)
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] })
    const centre = async (name: string) => {
      const b = (await tileOf(page, withMaps, name).boundingBox())!
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
    }
    const slideTo = async (from: { x: number; y: number }, to: { x: number; y: number }) => {
      for (let i = 1; i <= 8; i++) {
        await touch('touchMove', { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 })
        await page.waitForTimeout(16)
      }
    }
    const held = await centre('rome-20.jpg')
    await touch('touchStart', held)
    await page.waitForTimeout(650)
    expect(await barCount(page).textContent()).toBe(selectedText(1))
    await page.locator('.sel-hint').waitFor()
    const second = await centre('rome-19.jpg') // measured after the header turned into the selection bar
    await slideTo(held, second)
    expect(await barCount(page).textContent()).toBe(selectedText(2))
    await slideTo(second, await centre('rome-20.jpg'))
    expect(await barCount(page).textContent()).toBe(selectedText(1))
    await touch('touchEnd')
    expect(await barCount(page).textContent()).toBe(selectedText(1))
    expect(await page.locator('.ag-scroll').evaluate((e) => e.scrollTop)).toBe(0)
    expect((await page.locator('.sp-sheet').boundingBox())!.height).toBe(sheet.height) // the sheet's handle did not take the finger
    expect((await fakeLog(page)).cameras.length).toBe(moves) // and the map did not move
    await shot(page, 'phone-light-slide', 'R-105')
    await tileOf(page, withMaps, 'rome-19.jpg').tap() // a tap toggles while selecting
    expect(await barCount(page).textContent()).toBe(selectedText(2))
    const again = await centre('rome-20.jpg')
    await touch('touchStart', again) // already selected: the slide deselects
    await page.waitForTimeout(650)
    await slideTo(again, await centre('rome-19.jpg'))
    await touch('touchEnd')
    await page.waitForFunction(() => document.querySelectorAll('.ag-t[aria-selected="true"]').length === 0)
  })

  test('R-105: a box in the grid scrolls it at the bottom edge and reaches photos below the fold; Esc cancels it', async () => {
    const { page } = await open(withMaps, { who: 'dana' })
    await openMap(page, withMaps)
    await tiles(page).first().waitFor()
    const pane = (await page.locator('.ag-scroll').boundingBox())!
    const first = (await tiles(page).first().boundingBox())!
    await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2)
    await page.mouse.down()
    await page.mouse.move(first.x + first.width / 2, pane.y + pane.height + 30, { steps: 10 })
    await page.waitForFunction(() => document.querySelector('.ag-scroll')!.scrollTop > 100)
    await page.keyboard.press('Escape') // the first Esc only cancels the box
    await page.locator('.sp-sel').waitFor({ state: 'detached' })
    await page.mouse.up()
    await page.locator('.ag-scroll').evaluate((e) => (e.scrollTop = 0))
    const again = (await tiles(page).first().boundingBox())!
    await page.mouse.move(again.x + again.width / 2, again.y + again.height / 2)
    await page.mouse.down()
    await page.mouse.move(again.x + again.width / 2, pane.y + pane.height + 30, { steps: 10 })
    await page.waitForFunction(() => {
      const e = document.querySelector('.ag-scroll')!
      return e.scrollTop + e.clientHeight >= e.scrollHeight - 2
    })
    await page.mouse.up()
    expect(await barCount(page).textContent()).toBe(areaSelectedText(23)) // all 23, also Oslo below the fold
  })

  test('dark scheme and Traditional Chinese on a phone, and the grid still follows the map', async () => {
    const { page } = await open(withMaps, { phone: true, scheme: 'dark', locale: 'zh-Hant' })
    await page.goto(withMaps.server.url + '/photos')
    await radio(page, 'map', 'zh-Hant').click()
    await page.getByRole('button', { name: t('map.turn_on', undefined, 'zh-Hant') }).click()
    await mapReady(page)
    expect((await fakeLog(page)).created[0].scheme).toBe('DARK')
    await page.waitForFunction((text) => document.querySelector('.sp-count')?.textContent === text, t('split.in_area.other', { n: AREA_ORDER.length }, 'zh-Hant'))
    await shot(page, 'phone-dark-hant', 'R-099-split')
  })
})

describe('isolation', () => {
  test("another account's photos never appear in the map points, the places, the filters or the browser", async () => {
    const bobId = withMaps.ids.get('sydney-bob.jpg')!
    const aliceIds = new Set(ALICE.map((shot) => withMaps.ids.get(shot.name)!))
    const asAlice = await mapPoints(withMaps.server, withMaps.alice)
    expect(asAlice.map((p) => p.id).sort()).toEqual([...aliceIds].filter((id) => ![withMaps.ids.get('nogps-1.jpg'), withMaps.ids.get('nogps-2.jpg')].includes(id)).sort())
    expect((await mapPoints(withMaps.server, withMaps.people.bob!)).map((p) => p.id)).toEqual([bobId])
    const places = await api(withMaps.server.url, '/photos/places', { token: withMaps.alice.token })
    expect(await places.text()).not.toMatch(/AU|Sydney|Australia/)
    // Asking for Bob's place or his id directly finds nothing.
    for (const q of ['?country=AU', '?place=Sydney%2C%20AU']) {
      expect(await mapPoints(withMaps.server, withMaps.alice, q)).toEqual([])
      const list = await api(withMaps.server.url, '/photos' + q, { token: withMaps.alice.token })
      expect(((await list.json()) as { data: { items?: unknown[]; photos?: unknown[] } }).data).not.toMatchObject({ items: [expect.anything()] })
    }
    expect((await api(withMaps.server.url, `/files/${bobId}/thumbnail?size=256`, { token: withMaps.alice.token })).status).toBe(404)
    expect((await api(withMaps.server.url, '/photos/map', {})).status).toBe(401)

    const { page } = await open(withMaps)
    await openMap(page, withMaps)
    expect(await page.content()).not.toContain(bobId)
    expect((await pinCounts(page)).reduce((a, b) => a + b, 0)).toBe(7)
    await radio(page, 'place').click()
    await page.locator('.ph-hdr.none').waitFor()
    expect(await page.content()).not.toContain(bobId)
    expect(await headers(page)).not.toContain('Australia')
  })

  test("Bob's own map shows only his single photo", async () => {
    const { page } = await open(withMaps, { who: 'bob' })
    await openMap(page, withMaps)
    expect(await pinCounts(page)).toEqual([1])
    expect(await page.locator('.mp-chip.noloc').count()).toBe(0)
  })
})
