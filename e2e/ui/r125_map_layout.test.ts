// R-125(c) MP-12 and MP-13 (design/reviews/R-125-map-layout.md): on a phone the chip about photos without a location covers
// no pin when the map opens and after Show All Photos, also where selecting has moved the chip up. Then the sheet's
// motion and the size of the buttons on a wide touch screen. The map provider is a tiny fake SDK; the pins are the app's own.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import type { Browser, BrowserContextOptions, Locator, Page } from 'playwright-core'
import { translate } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { ENGINES, launch, startServer, USER_PASSWORD, type Engine, type Server } from './harness'
import { shot } from './media'
import { api, baseJpegs, register, upload, withExifDate, withExifGps, type Account } from './photos_data'

const t = (key: MessageKey) => translate('en', key)

const FAKE_SDK = `(() => {
  class Map {
    constructor(el, o) { this.c = o.center; this.z = o.zoom; this.l = {}; el.style.background = '#cde' }
    getCenter() { return { lat: () => this.c.lat, lng: () => this.c.lng } }
    getZoom() { return this.z }
    moveCamera(c) { this.c = c.center; this.z = c.zoom; setTimeout(() => this.l.idle && this.l.idle(), 0) }
    addListener(e, f) { this.l[e] = f }
  }
  class Geocoder { async geocode() { return { results: [] } } }
  window.google = { maps: { importLibrary: async (name) => (name === 'geocoding' ? { Geocoder } : { Map }) } }
  window[new URL(document.currentScript.src).searchParams.get('callback')]()
})()`

// Two places, the southern one at the start side, so far apart from north to south that fitting them fills the height.
const NORTH = { lat: 48.9, lng: 2.6 }
const SOUTH = { lat: 48.6, lng: 2.33 }

let server: Server
let alice: Account
const browsers = new Map<Engine, Browser>()

beforeAll(async () => {
  server = await startServer({ MAPS_GOOGLE_API_KEY: 'FAKE_BROWSER_KEY' })
  for (const engine of ENGINES) browsers.set(engine, await launch(engine))
  const bases = await baseJpegs(browsers.get('chromium')!)
  alice = await register(server.url, 'alice', USER_PASSWORD)
  await upload(server.url, alice, 'north.jpg', withExifGps(bases[0], '2024:05:01 10:00:00', NORTH.lat, NORTH.lng), 'image/jpeg')
  await upload(server.url, alice, 'south.jpg', withExifGps(bases[1], '2024:05:02 10:00:00', SOUTH.lat, SOUTH.lng), 'image/jpeg')
  await upload(server.url, alice, 'nowhere.jpg', withExifDate(bases[2], '2024:05:03 10:00:00'), 'image/jpeg')
  // GPS is read in the background after the upload.
  for (let tries = 0; ; tries++) {
    const r = await api(server.url, '/photos/map', { token: alice.token })
    if (((await r.json()) as { data: { points: unknown[] } }).data.points.length === 2) break
    if (tries > 100) throw new Error('GPS not read')
    await Bun.sleep(100)
  }
}, 120_000)

afterAll(async () => {
  for (const browser of browsers.values()) await browser.close()
  server?.stop()
})

/** WebKit on a locked screen delivers the mouse to the wrong place, so there the event is dispatched. */
const press = (engine: Engine, target: Locator) => (engine === 'webkit' ? target.dispatchEvent('click') : target.click())

/** The pins the chip lies over, once both pins are drawn. */
async function covered(page: Page): Promise<string[]> {
  await page.locator('.mp-pins .mp-pin').nth(1).waitFor()
  await page.locator('.mp-chip.noloc').waitFor()
  await page.waitForTimeout(800)
  return page.locator('.mp-wrap').evaluate((map) => {
    const chip = map.querySelector('.mp-chip.noloc')!.getBoundingClientRect()
    return [...map.querySelectorAll('.mp-pin')].flatMap((pin) => {
      const r = pin.getBoundingClientRect()
      const box = map.getBoundingClientRect()
      return r.left < chip.right && chip.left < r.right && r.top < chip.bottom && chip.top < r.bottom ? [`pin ${Math.round(r.top)}-${Math.round(r.bottom)}, chip ${Math.round(chip.top)}-${Math.round(chip.bottom)}, map ${Math.round(box.width)}x${Math.round(box.height)}`] : []
    })
  })
}

describe.each(ENGINES)('%s', (engine) => {
  /** A screen on the map, turned on, with the tiny fake SDK; `run` gets the page. */
  async function onMap(screen: BrowserContextOptions, run: (page: Page) => Promise<void>): Promise<void> {
    const ctx = await browsers.get(engine)!.newContext({ locale: 'en-US', ...screen })
    ctx.setDefaultTimeout(10_000)
    try {
      await ctx.route(
        (url) => !url.href.startsWith(server.url),
        (route) => (route.request().url().startsWith('https://maps.googleapis.com/') ? route.fulfill({ contentType: 'application/javascript', body: FAKE_SDK }) : route.abort()),
      )
      expect((await ctx.request.post(server.url + '/api/v1/auth/login', { data: { identifier: alice.email, password: USER_PASSWORD } })).status()).toBe(200)
      const page = await ctx.newPage()
      await page.goto(server.url + '/photos')
      await page.locator('.ph img.in').first().waitFor()
      await press(engine, page.getByRole('radio', { name: t('view.map'), exact: true }))
      // Turning it on is remembered for the account, so the card shows in the first test only.
      const turnOn = page.getByRole('button', { name: t('map.turn_on'), exact: true })
      await turnOn.or(page.locator('.mp-pins .mp-pin').first()).first().waitFor()
      if (await turnOn.isVisible()) await press(engine, turnOn)
      await run(page)
    } finally {
      await ctx.close()
    }
  }

  const onPhoneMap = (run: (page: Page) => Promise<void>) => onMap({ viewport: { width: 390, height: 844 } }, run)
  const showAll = (page: Page) => press(engine, page.locator('.mp-ctl').getByRole('button', { name: t('map.fit'), exact: true }))

  test('MP-12: on a phone the chip covers no pin, on opening and after Show All Photos', () =>
    onPhoneMap(async (page) => {
      const opened = await covered(page)
      await shot(page, `noloc-chip-${engine}`, 'r125_layout')
      expect(opened).toEqual([])
      await press(engine, page.getByRole('button', { name: t('map.zoom_out'), exact: true }))
      await showAll(page)
      expect(await covered(page)).toEqual([])
    }))

  test('MP-13: with the sheet collapsed and photos selected, selecting moves no pin and Show All Photos frees the chip', () =>
    onPhoneMap(async (page) => {
      await covered(page)
      const grabber = page.getByRole('slider', { name: t('split.grabber') })
      await grabber.press('ArrowDown')
      await page.locator('.sp-sheet.collapsed').waitFor()
      await page.waitForTimeout(800)
      // Against the map's own box, rounded: where the pins are, whatever lies over them.
      const pins = () =>
        page.locator('.mp-wrap').evaluate((map) => [...map.querySelectorAll('.mp-pin')].map((pin) => `${Math.round(pin.getBoundingClientRect().left)},${Math.round(pin.getBoundingClientRect().top - map.getBoundingClientRect().top)}`))
      const before = await pins()
      await press(engine, page.locator('.sp-sheet').getByRole('button', { name: t('split.select_all'), exact: true }))
      await page.locator('.sp.lifted').waitFor()
      await page.waitForTimeout(800)
      expect(await pins()).toEqual(before)
      await showAll(page)
      await shot(page, `noloc-chip-selecting-${engine}`, 'r125_layout')
      expect(await covered(page)).toEqual([])
    }))

  test('the phone sheet moves between its snaps with --ease-io, and jumps with reduced motion', () =>
    onPhoneMap(async (page) => {
      const sheet = page.locator('.sp-sheet')
      await sheet.waitFor()
      const transition = () => sheet.evaluate((e) => `${getComputedStyle(e).transitionDuration} ${getComputedStyle(e).transitionTimingFunction}`)
      expect(await transition()).toBe('0.35s cubic-bezier(0.65, 0, 0.35, 1)')
      await page.emulateMedia({ reducedMotion: 'reduce' })
      expect(parseFloat(await transition())).toBeLessThan(0.01)
    }))

  /** The buttons of the split view smaller than `min` px either way. Not a photo's tick (its hit area is larger) nor what cannot be pressed. */
  const small = (page: Page, min: number) =>
    page.locator('.sp').evaluate((view, min) => [...view.querySelectorAll('button:not(.ag-t .tk, [tabindex="-1"]), a[href]')].flatMap((e) => {
      const r = e.getBoundingClientRect()
      return e.checkVisibility() && (r.width < min - 0.5 || r.height < min - 0.5) ? [`${e.getAttribute('aria-label') ?? e.textContent} ${Math.round(r.width)}x${Math.round(r.height)}`] : []
    }), min)

  /** The heights and overflow of the grid pane's header, and where the first photo stands. */
  const header = (page: Page) =>
    page.locator('.sp-pane').evaluate((pane) => {
      // What stands above the photos, without the slide hint that is shown once.
      const hint = pane.querySelector('.sel-hint')?.getBoundingClientRect().height ?? 0
      const box = pane.getBoundingClientRect()
      const count = pane.querySelector<HTMLElement>('.sp-count')!
      return {
        pane: Math.round(box.width),
        header: Math.round(pane.querySelector('.sp-grid')!.getBoundingClientRect().top - box.top - hint),
        // The canvas, not a tile: a selected tile is drawn smaller.
        photo: Math.round(pane.querySelector('.ag-canvas')!.getBoundingClientRect().top),
        out: [...pane.querySelectorAll('.sp-hd > button')].filter((b) => b.getBoundingClientRect().right > box.right + 0.5).length,
        countCut: count.scrollWidth > count.clientWidth || count.getBoundingClientRect().height > pane.querySelector('.sp-hd')!.getBoundingClientRect().height,
      }
    })

  test('on a wide touch screen the narrowest grid pane holds the selection bar, at the height of the plain header', () =>
    onMap({ viewport: { width: 1180, height: 820 }, hasTouch: true }, async (page) => {
      await page.locator('.mp-pins .mp-pin').first().waitFor()
      await page.locator('.ag-t').first().waitFor()
      for (const key of ['End', 'Home']) {
        await page.locator('.sp-div').press(key)
        await page.waitForTimeout(500)
        const plain = await header(page)
        await press(engine, page.locator('.ag-t .tk').first())
        await page.locator('.sp-sel').waitFor()
        await page.waitForTimeout(500)
        const selecting = await header(page)
        await shot(page, `split-selecting-touch-${key}-${engine}`, 'r125_layout')
        expect({ key, header: selecting.header, out: selecting.out, small: await small(page, 44) }).toEqual({ key, header: plain.header, out: 0, small: [] })
        expect(selecting.countCut).toBe(false)
        await press(engine, page.getByRole('button', { name: t('photos.deselect'), exact: true }))
      }
    }))

  /** Is it visible, as seen half a second after `key` was pressed on the grabber, with the sheet slowed to 4 s? */
  async function midMotion(page: Page, key: 'ArrowUp' | 'ArrowDown', selector: string): Promise<string> {
    await page.getByRole('slider', { name: t('split.grabber') }).press(key)
    await page.waitForTimeout(500)
    return page.locator(selector).evaluate((e) => getComputedStyle(e).visibility)
  }

  test('MP-14: the map and the photos stay until the phone sheet has finished moving', () =>
    onPhoneMap(async (page) => {
      await page.locator('.mp-pins .mp-pin').first().waitFor()
      await page.addStyleTag({ content: ':root { --d2: 4s !important }' })
      const hidden = (selector: string) => page.waitForFunction((s) => getComputedStyle(document.querySelector(s)!).visibility === 'hidden', selector)
      expect(await midMotion(page, 'ArrowUp', '.sp-map')).toBe('visible')
      await hidden('.sp-map')
      // Back to half: the map is there at once.
      expect(await midMotion(page, 'ArrowDown', '.sp-map')).toBe('visible')
      expect(await midMotion(page, 'ArrowDown', '.sp-sheet-body')).toBe('visible')
      await hidden('.sp-sheet-body')
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.getByRole('slider', { name: t('split.grabber') }).press('ArrowUp')
      await page.getByRole('slider', { name: t('split.grabber') }).press('ArrowDown')
      expect(await page.locator('.sp-sheet-body').evaluate((e) => getComputedStyle(e).visibility)).toBe('hidden')
    }))

  test('MP-16, MP-17: with a mouse the narrowest grid pane keeps the count beside Select All, and selecting moves no photo', () =>
    onMap({ viewport: { width: 1180, height: 820 } }, async (page) => {
      // A narrower width remembered from before.
      await page.evaluate(() => localStorage.setItem('photos.split', '320'))
      await page.reload()
      await page.locator('.mp-pins .mp-pin').first().waitFor()
      await page.locator('.ag-t').first().waitFor()
      const divider = page.locator('.sp-div')
      expect(await divider.getAttribute('aria-valuenow')).toBe('400')
      await divider.press('End')
      await page.waitForTimeout(500)
      const plain = await header(page)
      await press(engine, page.locator('.ag-t .tk').first())
      await page.locator('.sp-sel').waitFor()
      await page.waitForTimeout(500)
      const selecting = await header(page)
      await shot(page, `split-selecting-mouse-${engine}`, 'r125_layout')
      // Where the text itself ends, also when it runs out of its box.
      const gap = await page.locator('.sp-sel').evaluate((bar) => {
        const range = document.createRange()
        range.selectNodeContents(bar.querySelector('.sp-count')!)
        return Math.round(bar.querySelector('.sp-link')!.getBoundingClientRect().left - range.getBoundingClientRect().right)
      })
      expect(gap).toBeGreaterThanOrEqual(0)
      expect({ pane: selecting.pane, header: selecting.header, photo: selecting.photo, countCut: selecting.countCut }).toEqual({ pane: 400, header: plain.header, photo: plain.photo, countCut: false })
    }))

  for (const touch of [true, false]) {
    test(`a wide ${touch ? 'touch screen has buttons of 44 px' : 'window keeps its small buttons for a mouse'}`, () =>
      onMap({ viewport: { width: 1180, height: 820 }, hasTouch: touch }, async (page) => {
        await page.locator('.mp-pins .mp-pin').first().waitFor()
        await page.waitForTimeout(800)
        const found: Record<string, string[]> = { opened: await small(page, 44) }
        await press(engine, page.locator('.mp-pins .mp-pin').first())
        await page.locator('.pc.docked').waitFor()
        await page.waitForTimeout(500)
        found.card = await small(page, 44)
        await press(engine, page.locator('.sp').getByRole('button', { name: t('split.select_area'), exact: true }))
        await page.locator('.sp-sel').waitFor()
        await page.waitForTimeout(500)
        found.selecting = await small(page, 44)
        if (touch) expect(found).toEqual({ opened: [], card: [], selecting: [] })
        else expect(found.selecting.some((b) => b.startsWith(`${t('photos.deselect')} 32x32`))).toBe(true)
      }))
  }
})
