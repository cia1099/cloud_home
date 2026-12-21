// R-114 in real browsers (Chromium and WebKit, desktop and a 390x844 phone): with Google chosen and a fresh profile, the
// FIRST open of Photos > Map (and of the lightbox's small map) builds exactly one map, and it is drawn.
// The Google script is answered by a scripted stand-in with the real script's ordering: the script's `onload` fires first
// while `google.maps.importLibrary` does not exist yet; a little later the library appears and the page's `callback`
// function (named in the script URL) is called. A loader that trusts `onload` alone calls a missing importLibrary and
// never builds a map.
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import type { Browser, BrowserContext, Locator, Page } from 'playwright-core'
import { translate } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { ENGINES, launch, startServer, USER_PASSWORD, type Engine, type Server } from './harness'
import { shot } from './media'
import { api, baseJpegs, register, upload, withExifGps, type Account } from './photos_data'

const t = (key: MessageKey) => translate('en', key)

const LATE_GOOGLE = `(() => {
  const log = (window.__google = { maps: [] })
  class Map {
    constructor(el) {
      log.maps.push({ drawn: true })
      el.style.background = '#cde'
      el.dataset.drawn = '1'
    }
    getCenter() { return { lat: () => 0, lng: () => 0 } }
    getZoom() { return 3 }
    moveCamera() { setTimeout(() => this.idle && this.idle(), 0) }
    addListener(event, fn) { if (event === 'idle') this.idle = fn }
  }
  class Geocoder { async geocode() { return { results: [] } } }
  const callback = new URL(document.currentScript.src).searchParams.get('callback')
  window.google = { maps: {} } // what exists when the script's onload fires
  setTimeout(() => {
    window.google.maps.importLibrary = async (name) => (name === 'geocoding' ? { Geocoder } : { Map })
    window[callback]()
  }, 500)
})()`

interface Stub {
  maps: { drawn: boolean }[]
}
const stub = (page: Page) => page.evaluate(() => (window as unknown as { __google: Stub }).__google.maps)

let server: Server
let alice: Account
let photoId: string
const browsers = new Map<Engine, Browser>()
const contexts: BrowserContext[] = []

beforeAll(async () => {
  server = await startServer({ MAPS_GOOGLE_API_KEY: 'FAKE_BROWSER_KEY' })
  alice = await register(server.url, 'r114', USER_PASSWORD)
  const chromium = await launch('chromium')
  browsers.set('chromium', chromium)
  const [base] = await baseJpegs(chromium)
  photoId = await upload(server.url, alice, 'paris.jpg', withExifGps(base, '2024:05:01 10:00:00', 48.8566, 2.3522), 'image/jpeg')
  for (let tries = 0; ; tries++) {
    const r = await api(server.url, '/photos/map', { token: alice.token })
    if (((await r.json()) as { data: { points: unknown[] } }).data.points.length === 1) break
    if (tries > 100) throw new Error('GPS of the photo was not read')
    await Bun.sleep(100)
  }
  browsers.set('webkit', await launch('webkit'))
}, 120_000)

afterEach(async () => {
  for (const c of contexts.splice(0)) await c.close().catch(() => undefined)
})
afterAll(async () => {
  for (const b of browsers.values()) await b.close().catch(() => undefined)
  server?.stop()
})

/** A touch tap on the phone; a mouse click on desktop. Playwright's WebKit mouse lands at wrong coordinates on this host, so desktop WebKit gets the click event dispatched on the element. */
async function press(target: Locator, engine: Engine, phone: boolean): Promise<void> {
  if (phone) await target.tap()
  else if (engine === 'webkit') await target.dispatchEvent('click')
  else await target.click()
}

/** A fresh profile (nothing stored on the device), signed in, with the scripted Google answering its script request. */
async function freshPage(engine: Engine, phone: boolean, mapOn: boolean): Promise<Page> {
  const ctx = await browsers.get(engine)!.newContext({
    locale: 'en-US',
    viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    hasTouch: phone,
  })
  ctx.setDefaultTimeout(15_000)
  contexts.push(ctx)
  await ctx.route(
    (url) => !url.href.startsWith(server.url),
    (route) => (route.request().url().startsWith('https://maps.googleapis.com/') ? route.fulfill({ contentType: 'application/javascript', body: LATE_GOOGLE }) : route.abort()),
  )
  expect((await ctx.request.post(`${server.url}/api/v1/auth/login`, { data: { identifier: alice.email, password: USER_PASSWORD } })).status()).toBe(200)
  if (mapOn) await ctx.addInitScript(() => localStorage.setItem('maps.enabled', '1'))
  return ctx.newPage()
}

for (const engine of ENGINES) {
  for (const phone of [false, true]) {
    describe(`${engine}, ${phone ? 'phone 390x844' : 'desktop 1280x800'}`, () => {
      test('Photos > Map opened first: exactly one map is built and drawn', async () => {
        const page = await freshPage(engine, phone, false)
        await page.goto(`${server.url}/photos`)
        await press(page.getByRole('radio', { name: t('view.map'), exact: true }), engine, phone)
        await press(page.getByRole('button', { name: t('map.turn_on') }), engine, phone)
        await page.waitForFunction(() => (window as unknown as { __google?: Stub }).__google?.maps.some((m) => m.drawn))
        await page.waitForTimeout(2000) // a stale second map or a late rebuild would show up by now
        const maps = await stub(page)
        expect(maps).toHaveLength(1)
        expect(maps[0].drawn).toBe(true)
        expect(await page.locator('.mp-host[data-drawn="1"]').count()).toBe(1)
        await shot(page, `r114-photos-map-${engine}-${phone ? 'phone' : 'desktop'}`, 'R-114')
      })

      test('the lightbox mini map, opened first: exactly one map is built and drawn', async () => {
        const page = await freshPage(engine, phone, true)
        await page.goto(`${server.url}/photos`)
        await page.locator(`.ph[data-id="${photoId}"]`).waitFor()
        const tile = page.locator(`.ph[data-id="${photoId}"]`)
        if (phone) await tile.tap()
        else if (engine === 'webkit') await tile.dispatchEvent('dblclick') // Playwright's WebKit mouse lands at wrong coordinates on this host
        else await tile.dblclick()
        await page.getByRole('dialog').waitFor()
        if (phone) await page.getByRole('button', { name: /info/i }).first().tap()
        else await page.keyboard.press('i')
        await page.waitForFunction(() => (window as unknown as { __google?: Stub }).__google?.maps.some((m) => m.drawn))
        await page.waitForTimeout(2000)
        const maps = await stub(page)
        expect(maps).toHaveLength(1)
        expect(await page.locator('.mp-mini .mp-host[data-drawn="1"]').count()).toBe(1)
        await shot(page, `r114-lightbox-map-${engine}-${phone ? 'phone' : 'desktop'}`, 'R-114')
      })
    })
  }
}
