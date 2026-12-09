// R-099 Photos "By Place" and the Map in a real browser against the real server, with a FAKE map provider:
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
const BOB: Shot[] = [{ name: 'sydney-bob.jpg', date: '2024:06:01 10:00:00', gps: [-33.8688, 151.2093] }]
// What By Place must show, newest first inside each section: France (4), Japan (2), China (1), then No Location.
const PLACE_ORDER = ['paris-2.jpg', 'paris-3.jpg', 'paris-1.jpg', 'paris-4.jpg', 'tokyo-1.jpg', 'tokyo-2.jpg', 'beijing-1.jpg', 'nogps-1.jpg', 'nogps-2.jpg']
const DATE_ORDER = ['nogps-1.jpg', 'tokyo-1.jpg', 'paris-2.jpg', 'paris-3.jpg', 'paris-1.jpg', 'paris-4.jpg', 'tokyo-2.jpg', 'beijing-1.jpg', 'nogps-2.jpg']

/** Stand-in for the Google Maps JavaScript API: draws a flat colour, remembers how the app created it and where the camera went. */
const FAKE_SDK = `(() => {
  const log = (window.__fakeMaps = { created: [], cameras: [] })
  class Map {
    constructor(el, o) {
      this.c = o.center; this.z = o.zoom; this.l = {}
      el.dataset.fake = o.colorScheme
      el.style.background = o.colorScheme === 'DARK' ? '#223' : '#cde'
      log.created.push({ scheme: o.colorScheme, zoom: o.zoom, interactive: o.gestureHandling !== 'none' })
    }
    getCenter() { return { lat: () => this.c.lat, lng: () => this.c.lng } }
    getZoom() { return this.z }
    moveCamera(c) { this.c = c.center; this.z = c.zoom; log.cameras.push(c.zoom); setTimeout(() => this.l.idle && this.l.idle(), 0) }
    addListener(e, f) { this.l[e] = f }
  }
  window.google = { maps: { importLibrary: async () => ({ Map }) } }
})()`

interface Site {
  server: Server
  alice: Account
  bob: Account | null
  ids: Map<string, string>
}

let browser: Browser
let bases: Buffer[]
let home: string
let withMaps: Site
let noMaps: Site

async function seed(server: Server, withBob: boolean): Promise<Site> {
  const alice = await register(server.url, 'alice', USER_PASSWORD)
  const bob = withBob ? await register(server.url, 'bob', USER_PASSWORD) : null
  const ids = new Map<string, string>()
  const put = async (who: Account, shots: Shot[]) => {
    for (const [i, s] of shots.entries()) {
      const base = bases[i % bases.length]
      const bytes = s.gps ? withExifGps(base, s.date, s.gps[0], s.gps[1]) : withExifDate(base, s.date)
      ids.set(s.name, await upload(server.url, who, s.name, bytes, 'image/jpeg'))
    }
  }
  await put(alice, ALICE)
  if (bob) await put(bob, BOB)
  // The place and GPS are read in the background after the upload.
  for (const [who, count] of [[alice, ALICE.filter((s) => s.gps).length], ...(bob ? ([[bob, BOB.length]] as const) : [])] as const) {
    for (let tries = 0; ; tries++) {
      const points = await mapPoints(server, who)
      if (points.length === count) break
      if (tries > 100) throw new Error(`GPS of ${who.email} not read: ${points.length}/${count}`)
      await Bun.sleep(100)
    }
  }
  return { server, alice, bob, ids }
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
  withMaps = await seed(await startServer({ HOME: home }), true)
  noMaps = await seed(await startServer(), false)
}, 120_000)

const opened: BrowserContext[] = []
afterEach(async () => {
  for (const c of opened.splice(0)) await c.close().catch(() => undefined)
})
afterAll(async () => {
  await browser?.close()
  withMaps?.server.stop()
  noMaps?.server.stop()
  if (home) rmSync(home, { recursive: true, force: true })
})

interface Opts {
  locale?: Locale
  scheme?: 'light' | 'dark'
  who?: 'alice' | 'bob'
  /** Tall enough that every section of the sample library is on screen (the wall draws only what is visible). */
  tall?: boolean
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
    viewport: { width: 1280, height: o.tall ? 2600 : 800 },
  })
  ctx.setDefaultTimeout(15_000)
  opened.push(ctx)
  const external: string[] = []
  await ctx.route(
    (url) => !url.href.startsWith(site.server.url),
    (route) => {
      external.push(route.request().url())
      return route.request().url().startsWith('https://maps.googleapis.com/') ? route.fulfill({ contentType: 'application/javascript', body: FAKE_SDK }) : route.abort()
    },
  )
  const who = o.who === 'bob' ? site.bob! : site.alice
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
  await pins(page).first().waitFor()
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
    await page.locator(`.ph[data-id="${withMaps.ids.get('tokyo-2.jpg')}"]`).click()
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
    await page.locator(`.ph[data-id="${noMaps.ids.get('paris-1.jpg')}"]`).click()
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

  test('Turn On loads the provider once, with the key; pins show every geotagged photo; Map is not remembered across a reload', async () => {
    const { page, external } = await open(withMaps)
    await openMap(page, withMaps)
    expect(external).toEqual([expect.stringMatching(/^https:\/\/maps\.googleapis\.com\/maps\/api\/js\?key=FAKE_BROWSER_KEY&.*language=en/)])
    expect(await pinCounts(page)).toSatisfy((counts: number[]) => counts.reduce((a, b) => a + b, 0) === 7 && counts.includes(4))
    expect(await page.locator('.mp-chip.noloc').textContent()).toBe(t('map.noloc.other', { n: 2 }))
    expect((await fakeLog(page)).created).toEqual([{ scheme: 'LIGHT', zoom: expect.any(Number), interactive: true }])
    await shot(page, 'r099-map-light', 'R-099')
    await page.reload()
    await radio(page, 'date').waitFor()
    expect(await radio(page, 'date').getAttribute('aria-checked')).toBe('true') // opens in a grid again
    expect(await page.locator('.mp-view').count()).toBe(0)
    // Turned on stays on this device: Map now opens straight to the map.
    await radio(page, 'map').click()
    await pins(page).first().waitFor()
  })

  test('the map follows the colour scheme and the UI language', async () => {
    const { page, external } = await open(withMaps, { scheme: 'dark', locale: 'zh-Hant' })
    await page.goto(withMaps.server.url + '/photos')
    await radio(page, 'map', 'zh-Hant').click()
    await page.getByRole('button', { name: t('map.turn_on', undefined, 'zh-Hant') }).click()
    await pins(page).first().waitFor()
    expect((await fakeLog(page)).created[0].scheme).toBe('DARK')
    expect(external[0]).toContain('language=zh-TW')
    expect(await page.locator('.mp-view').getAttribute('class')).toBeTruthy()
    await shot(page, 'r099-map-dark-hant', 'R-099')
  })

  test('clicking a cluster zooms in; a cluster at one spot opens its photos; a photo opens the lightbox; Esc closes', async () => {
    const { page } = await open(withMaps)
    await openMap(page, withMaps)
    const fitted = await lastZoom(page)
    const before = await pinCounts(page)
    await pins(page).filter({ has: page.locator('.mp-bdg', { hasText: /^4$/ }) }).click()
    await page.waitForFunction((z) => (window as unknown as { __fakeMaps: { cameras: number[] } }).__fakeMaps.cameras.at(-1)! > z, fitted)
    expect(await page.locator('aside.mp-panel').count()).toBe(0) // the four are 200 m apart: zooming separates them
    await pins(page).first().waitFor()
    expect(await pinCounts(page)).not.toEqual(before)
    await page.keyboard.press('Home') // show all photos again
    await page.waitForFunction((z) => (window as unknown as { __fakeMaps: { cameras: number[] } }).__fakeMaps.cameras.at(-1)! <= z + 0.01, fitted)

    // The two Tokyo photos share one spot, so zooming never separates them: keep clicking the two-photo pin until the panel opens.
    for (let i = 0; i < 12 && (await page.locator('aside.mp-panel').count()) === 0; i++) {
      await pins(page).filter({ has: page.locator('.mp-bdg', { hasText: /^[23]$/ }) }).first().click()
      await page.waitForTimeout(250)
    }
    const panel = page.locator('aside.mp-panel')
    await panel.waitFor()
    expect(await panel.locator('.small').textContent()).toBe(t('photos.count.other', { n: 2 }))
    await shot(page, 'r099-map-panel-light', 'R-099')
    await page.keyboard.press('Escape')
    await panel.waitFor({ state: 'detached' })

    await pins(page).filter({ has: page.locator('.mp-bdg', { hasText: /^2$/ }) }).click()
    await panel.waitFor()
    await panel.locator('.mp-pt').first().click()
    await page.getByRole('dialog').waitFor()
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({ state: 'detached' })
  })

  test('the lightbox info panel shows a small map for a geotagged photo only', async () => {
    const { page } = await open(withMaps, { tall: true })
    await page.goto(withMaps.server.url + '/photos')
    await radio(page, 'map').waitFor()
    await waitTiles(page, 9)
    await page.locator(`.ph[data-id="${withMaps.ids.get('beijing-1.jpg')}"]`).click()
    await page.getByRole('dialog').waitFor()
    await page.keyboard.press('i')
    await page.getByText(t('lb.show_on_map')).waitFor() // map switched off on this device: a card, no tiles
    expect(await page.evaluate(() => 'google' in window)).toBe(false)
    await page.keyboard.press('Escape')
    if (await page.getByRole('dialog').count()) await page.keyboard.press('Escape') // the first Esc may close the info panel
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    await page.locator(`.ph[data-id="${withMaps.ids.get('nogps-1.jpg')}"]`).click()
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

describe('isolation', () => {
  test("another account's photos never appear in the map points, the places, the filters or the browser", async () => {
    const bobId = withMaps.ids.get('sydney-bob.jpg')!
    const aliceIds = new Set([...withMaps.ids].filter(([name]) => name !== 'sydney-bob.jpg').map(([, id]) => id))
    const asAlice = await mapPoints(withMaps.server, withMaps.alice)
    expect(asAlice.map((p) => p.id).sort()).toEqual([...aliceIds].filter((id) => ![withMaps.ids.get('nogps-1.jpg'), withMaps.ids.get('nogps-2.jpg')].includes(id)).sort())
    expect((await mapPoints(withMaps.server, withMaps.bob!)).map((p) => p.id)).toEqual([bobId])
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
