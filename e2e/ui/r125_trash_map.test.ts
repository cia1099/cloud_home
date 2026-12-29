// R-125(c), round two: the layout faults of Trash and of the Photos map that can be measured. The map provider is a
// stand-in (no network, no key); its address lookup can be told to fail.
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import type { Browser, BrowserContext, Locator, Page } from 'playwright-core'
import { translate } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { ENGINES, launch, startServer, USER_PASSWORD, type Engine, type Server } from './harness'
import { shot } from './media'
import { api, baseJpegs, folder, register, upload, withExifGps, type Account } from './photos_data'

const t = (key: MessageKey, params?: Record<string, string | number>) => translate('en', key, params)

const FAKE_SDK = `(() => {
  class Map {
    constructor(el, o) { this.c = o.center; this.z = o.zoom; this.l = {}; el.style.background = '#cde' }
    getCenter() { return { lat: () => this.c.lat, lng: () => this.c.lng } }
    getZoom() { return this.z }
    moveCamera(c) { this.c = c.center; this.z = c.zoom; setTimeout(() => this.l.idle && this.l.idle(), 0) }
    addListener(e, f) { this.l[e] = f }
  }
  class Geocoder {
    async geocode() {
      if (localStorage.getItem('fake.geocode') === 'fail') throw new Error('no')
      return { results: [{ formatted_address: '1 Very Long Street Name Indeed, 75004 Faketown, Far Away Country', address_components: [{ long_name: 'Paris 04 Hotel-de-Ville and the Old Quarter Around It', types: ['point_of_interest'] }] }] }
    }
  }
  window.google = { maps: { importLibrary: async (name) => (name === 'geocoding' ? { Geocoder } : { Map }) } }
  window[new URL(document.currentScript.src).searchParams.get('callback')]()
})()`

// Towns a little apart, many photos each: at every zoom some of their pins would lie on each other.
const TOWNS: [number, number, number][] = [[48.8566, 2.3522, 12], [50.8503, 4.3517, 10], [51.5072, -0.1276, 4], [49.6, 6.13, 3], [47.37, 8.54, 1], [52.37, 4.9, 2], [45.76, 4.83, 1], [41.9, 12.49, 3]]
const LONG = 'the minutes of the first half of the year with every appendix and the corrections that came later.txt'

let server: Server
let alice: Account
const browsers = new Map<Engine, Browser>()

beforeAll(async () => {
  server = await startServer({ MAPS_GOOGLE_API_KEY: 'FAKE_BROWSER_KEY' })
  for (const engine of ENGINES) browsers.set(engine, await launch(engine))
  alice = await register(server.url, 'alice', USER_PASSWORD)
  const bases = await baseJpegs(browsers.get('chromium')!)
  let n = 0
  for (const [lat, lng, count] of TOWNS)
    for (let i = 0; i < count; i++, n++) await upload(server.url, alice, `p${n}.jpg`, withExifGps(bases[n % bases.length], `2025:03:${String(1 + (n % 27)).padStart(2, '0')} 10:00:00`, lat + i * 0.00002, lng), 'image/jpeg')
  const home = await folder(server.url, alice, 'Family papers')
  const gone = [await upload(server.url, alice, LONG, Buffer.from('x'.repeat(17_000)), 'text/plain', home), await upload(server.url, alice, '週末旅行的照片.txt', Buffer.from('x'), 'text/plain'), await folder(server.url, alice, 'Old stuff')]
  for (let i = 0; i < 4; i++) gone.push(await upload(server.url, alice, `receipt-${i}.txt`, Buffer.from('x'), 'text/plain'))
  for (const id of gone) expect((await api(server.url, `/files/${id}`, { method: 'DELETE', token: alice.token })).ok).toBe(true)
  for (let tries = 0; ; tries++) {
    const map = (await (await api(server.url, '/photos/map', { token: alice.token })).json()) as { data: { points: unknown[] } }
    if (map.data.points.length === n) break
    if (tries > 100) throw new Error('GPS not read')
    await Bun.sleep(100)
  }
}, 180_000)

const opened: BrowserContext[] = []
afterEach(async () => {
  for (const context of opened.splice(0)) await context.close()
})
afterAll(async () => {
  for (const browser of browsers.values()) await browser.close()
  server?.stop()
})

async function open(engine: Engine, width: number, height: number, touch = width < 700): Promise<Page> {
  const ctx = await browsers.get(engine)!.newContext({ locale: 'en-US', viewport: { width, height }, hasTouch: touch })
  opened.push(ctx)
  ctx.setDefaultTimeout(10_000)
  await ctx.addInitScript(() => localStorage.setItem('ch.hint.slide', '1'))
  await ctx.route(
    (url) => !url.href.startsWith(server.url),
    (route) => (route.request().url().startsWith('https://maps.googleapis.com/') ? route.fulfill({ contentType: 'application/javascript', body: FAKE_SDK }) : route.abort()),
  )
  expect((await ctx.request.post(server.url + '/api/v1/auth/login', { data: { identifier: alice.email, password: USER_PASSWORD } })).status()).toBe(200)
  return ctx.newPage()
}
const box = async (target: Locator) => (await target.boundingBox())!
// WebKit: with this Mac's screen locked, Playwright's WebKit delivers mouse coordinates to the wrong place, so its clicks
// are dispatched on the element (as in r113.test.ts).
const press = (engine: Engine, target: Locator) => (engine === 'webkit' ? target.dispatchEvent('click') : target.click())

async function trash(engine: Engine, width: number, height = 800): Promise<Page> {
  const page = await open(engine, width, height)
  await page.goto(server.url + '/trash')
  await page.locator('.rrow').first().waitFor()
  return page
}

async function map(engine: Engine, width: number, height = 844, touch?: boolean): Promise<Page> {
  const page = await open(engine, width, height, touch)
  await page.goto(server.url + '/photos')
  await press(engine, page.getByRole('radio', { name: t('view.map'), exact: true }))
  await press(engine, page.getByRole('button', { name: t('map.turn_on') }))
  await page.locator('.mp-pins .mp-pin').first().waitFor()
  await page.locator('.mp-chip.loading').waitFor({ state: 'detached' })
  await page.locator('.ag-t').first().waitFor()
  await page.waitForTimeout(400) // the grid follows the settled map
  return page
}

/** Pairs of pins (badges included) that cover each other, with every pin at rest (the one under the pointer is drawn larger). */
async function overlaps(page: Page): Promise<number> {
  await page.mouse.move(0, 0)
  await page.waitForTimeout(400) // the pin shrinks back, the pins settle
  return page.locator('.mp-pins .mp-pin').evaluateAll((pins) => {
    const boxes = pins.map((pin) => {
      const own = pin.getBoundingClientRect()
      const badge = pin.querySelector('.mp-bdg')?.getBoundingClientRect()
      return { left: Math.min(own.left, badge?.left ?? own.left), right: Math.max(own.right, badge?.right ?? own.right), top: Math.min(own.top, badge?.top ?? own.top), bottom: Math.max(own.bottom, badge?.bottom ?? own.bottom) }
    })
    return boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5)).length
  })
}

describe.each([...ENGINES])('Trash layout in %s', (engine) => {
  for (const width of [390, 800, 1280]) {
    test(`${width} px: the days left are read in full, a long name ends in "...", and selecting moves nothing`, async () => {
      const page = await trash(engine, width)
      for (const row of await page.locator('.rrow').all()) {
        const chip = row.locator('.chip')
        const [c, acts] = [await box(chip), await box(row.locator('.racts'))]
        expect(await chip.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
        // Nothing lies over the chip: it is what is hit at both of its ends.
        expect(await chip.evaluate((el) => [0.05, 0.95].every((at) => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.left + r.width * at, r.top + r.height / 2)) }))).toBe(true)
        if (width < 700) expect(c.x + c.width).toBeLessThanOrEqual(acts.x)
      }
      const long = page.locator('.rrow .rlabel', { hasText: 'minutes of the first half' })
      expect(await long.evaluate((el) => [el.scrollWidth > el.clientWidth, getComputedStyle(el).textOverflow])).toEqual([true, 'ellipsis'])
      expect(await page.getByText(t('trash.from', { folder: 'Family papers' })).count()).toBe(width < 700 ? 0 : 1)

      const [title, empty] = [await box(page.locator('.phead h1')), await box(page.getByRole('button', { name: t('trash.empty_trash') }))]
      expect(Math.abs(title.y + title.height / 2 - (empty.y + empty.height / 2))).toBeLessThan(6)
      const more = page.getByRole('button', { name: t('files.actions', { name: 'receipt-0.txt' }) })
      expect((await box(more)).width).toBe(width < 700 ? 44 : 28)
      if (width < 700) {
        expect((await box(page.locator('.rrow .rico').first())).x).toBe(16)
        expect((await box(more)).x + 44).toBeLessThanOrEqual(374)
      }
      await shot(page, `${engine}-${width}-trash`, 'R-125')

      const name = page.locator('.rrow .rname').first()
      const before = await box(name)
      await page.keyboard.press('ControlOrMeta+a')
      await page.locator('.selbar').waitFor()
      expect(await box(name)).toEqual(before)
    }, 60_000)
  }

  test('1280 px: the two actions appear for the keyboard, and a right-click opens the row menu', async () => {
    const page = await trash(engine, 1280)
    const restore = page.getByRole('button', { name: `${t('trash.restore')}: receipt-0.txt` })
    const opacity = () => restore.evaluate((el) => getComputedStyle(el).opacity)
    expect(await opacity()).toBe('0')
    await restore.focus()
    await page.waitForFunction((el) => getComputedStyle(el!).opacity === '1', await restore.elementHandle())
    await page.locator('.rrow', { hasText: 'receipt-1.txt' }).dispatchEvent('contextmenu', { clientX: 500, clientY: 400 })
    const menu = page.getByRole('menu')
    expect(await menu.getByRole('menuitem').allTextContents()).toEqual([t('trash.restore'), t('trash.delete_forever_menu')])
    expect(await menu.locator('hr').count()).toBe(1)
    await shot(page, `${engine}-1280-trash-menu`, 'R-125')
    await page.keyboard.press('Escape')
    await menu.waitFor({ state: 'detached' })
  }, 60_000)
})

describe.each([...ENGINES])('Map layout in %s', (engine) => {
  for (const width of [390, 800, 1280]) {
    test(`${width} px: no pin covers another`, async () => {
      const page = await map(engine, width)
      expect(await overlaps(page)).toBe(0)
      await shot(page, `${engine}-${width}-map`, 'R-125')
      for (let i = 0; i < 2; i++) {
        await press(engine, page.getByRole('button', { name: t('map.zoom_in') }).first())
        expect(await overlaps(page)).toBe(0)
      }
    }, 60_000)
  }

  test('390 px: selecting a photo in the half-open sheet moves neither the sheet nor the photo', async () => {
    const page = await map(engine, 390)
    const sheet = page.locator('.sp-sheet')
    const photo = page.locator('.ag-t').first() // fully above the floating bar
    const count = await box(page.locator('.sp-count'))
    expect(count.y + count.height / 2 - (await box(sheet)).y).toBeLessThanOrEqual(52) // no empty band under the grabber
    expect((await box(page.locator('.mp-pins'))).height).toBeGreaterThan(0)
    await press(engine, page.getByRole('button', { name: t('photos.select'), exact: true }))
    const before = [await box(sheet), await box(photo)]
    await press(engine, photo)
    await page.locator('.ag-t.on').waitFor()
    await page.waitForTimeout(300)
    const after = [await box(sheet), await box(photo)]
    expect(after[0]).toEqual(before[0])
    // The picked tile is drawn smaller: its middle stays where it was.
    expect(Math.abs(after[1].x + after[1].width / 2 - (before[1].x + before[1].width / 2))).toBeLessThan(0.5)
    expect(Math.abs(after[1].y + after[1].height / 2 - (before[1].y + before[1].height / 2))).toBeLessThan(0.5)
    expect((await box(page.locator('.sp-sel'))).height).toBe(61)
    const acts = page.locator('.selbar .acts')
    const [bar, tabs] = [await box(acts), await box(page.locator('.tabs'))]
    expect(bar.y + bar.height).toBeLessThanOrEqual(tabs.y)
    await shot(page, `${engine}-390-map-select`, 'R-125')

    // Esc in More closes the menu and nothing else (MP-8).
    await press(engine, acts.getByRole('button', { name: t('photos.more') }))
    await page.getByRole('menu').waitFor()
    await page.keyboard.press('Escape')
    await page.getByRole('menu').waitFor({ state: 'detached' })
    expect(await page.locator('.ag-t.on').count()).toBe(1)

    // Collapsed: the sheet is 112 px while selecting too, and the bar leaves its header free.
    await page.locator('.sp-grab').focus()
    await page.keyboard.press('ArrowDown')
    await page.waitForFunction(() => Math.round(document.querySelector('.sp-sheet')!.getBoundingClientRect().height) === 112)
    await page.waitForTimeout(300)
    expect((await box(acts)).y + (await box(acts)).height).toBeLessThanOrEqual((await box(sheet)).y)
    await shot(page, `${engine}-390-map-select-collapsed`, 'R-125')
  }, 60_000)

  test('390 px: the place card is one compact row of at most 120 px, found or not', async () => {
    const page = await map(engine, 390)
    const card = page.locator('.pc.docked')
    for (const lookup of ['ok', 'fail']) {
      await page.evaluate((v) => localStorage.setItem('fake.geocode', v), lookup)
      await page.locator('.mp-pins .mp-pin').nth(lookup === 'ok' ? 0 : 1).dispatchEvent('click')
      await card.waitFor()
      if (lookup === 'ok') await card.getByText('Very Long Street', { exact: false }).waitFor()
      else await card.getByRole('button', { name: t('retry') }).waitFor()
      expect((await box(card)).height).toBeLessThanOrEqual(120)
      expect((await box(card.locator('h2'))).width).toBeGreaterThan(250)
      expect((await box(card.locator('h2'))).height).toBeLessThanOrEqual(22)
      for (const target of [card.getByRole('link', { name: t('card.directions') }), card.getByRole('button', { name: t('preview.close') }), ...(lookup === 'fail' ? [card.getByRole('button', { name: t('retry') })] : [])]) {
        const size = await box(target)
        expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44)
      }
      await shot(page, `${engine}-390-map-card-${lookup}`, 'R-125')
    }
  }, 60_000)

  test('390 px: the chip is 44 px; an empty area shows its way out; offline is said once', async () => {
    const page = await map(engine, 390)
    await page.locator('.mp-wrap').focus()
    for (let i = 0; i < 4; i++) await page.keyboard.press('+')
    for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowDown')
    const out = page.locator('.sp-grid .state').getByRole('button', { name: t('map.fit') })
    await out.waitFor()
    const [button, tabs] = [await box(out), await box(page.locator('.tabs'))]
    expect(button.y + button.height).toBeLessThanOrEqual(tabs.y)
    expect(await out.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)')
    await shot(page, `${engine}-390-map-empty-area`, 'R-125')

    await page.context().setOffline(true)
    await page.evaluate(() => window.dispatchEvent(new Event('offline')))
    await page.getByText(t('map.offline')).waitFor()
    expect(await page.locator('.strip').count()).toBe(1)
    expect(await page.getByText(t('offline.strip')).count()).toBe(0)
    await shot(page, `${engine}-390-map-offline`, 'R-125')
  }, 60_000)

  test('844 x 390, touch: the close button of the place card is 44 px', async () => {
    const page = await map(engine, 844, 390, true)
    await page.locator('.mp-pins .mp-pin').first().dispatchEvent('click')
    const close = page.locator('.pc').getByRole('button', { name: t('preview.close') })
    await close.waitFor()
    await page.locator('.pc').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
    expect((await box(close)).width).toBe(44)
    await page.locator('.ag-t').first().dispatchEvent('click')
    await page.locator('.lightbox').waitFor()
    await page.locator('.lightbox').getByRole('button', { name: t('photos.info') }).dispatchEvent('click')
    await page.locator('.mp-nmb').dispatchEvent('click')
    const inViewer = page.locator('.pc.lbcard .pc-x')
    await inViewer.waitFor()
    await page.locator('.pc.lbcard').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
    expect((await box(inViewer)).width).toBe(44)
  }, 60_000)
})

// Last: it moves photos to the Trash.
describe.each([...ENGINES])('the viewer strip in %s', (engine) => {
  test('1280 px: the open photo stays in the middle after photos of new days are moved to Trash (LS-8)', async () => {
    const page = await open(engine, 1280, 800)
    await page.goto(server.url + '/photos')
    await page.locator('.ph img').first().waitFor()
    await page.locator('.ph').first().dispatchEvent('dblclick')
    const current = page.locator('.lbs [aria-current=true]')
    await current.waitFor()
    const moved = async (key: string) => {
      const from = await current.getAttribute('aria-label')
      await page.keyboard.press(key)
      await page.waitForFunction((label) => document.querySelector('.lbs [aria-current=true]')?.getAttribute('aria-label') !== label, from)
    }
    for (let i = 0; i < 14; i++) await moved('ArrowRight') // well away from both ends of the strip
    const off = async () => {
      await page.waitForTimeout(700) // a glide and the next photo settle
      const [item, strip] = [await box(current), await box(page.locator('.lbs'))]
      return Math.abs(item.x + item.width / 2 - (strip.x + strip.width / 2))
    }
    expect(await off()).toBeLessThan(1)
    for (let i = 0; i < 4; i++) {
      await moved('Delete')
      expect(await off()).toBeLessThan(1)
    }
  }, 60_000)
})
