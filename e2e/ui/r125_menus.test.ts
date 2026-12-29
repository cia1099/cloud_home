// R-125(b) every menu of the web app, from every button (and right-click) that opens one, in Chromium and WebKit at 390, 800, 1280 and 1680 px,
// against the real server: the menu is fully inside the window, next to its button, on top, and nothing behind it moves.
// The map provider is a tiny fake SDK, so no network and no key are needed. The player menus need ffmpeg for a test clip.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import type { Browser, BrowserContext, Locator, Page } from 'playwright-core'
import { FAKE_SDK } from './fake_maps'
import { translate } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { ADMIN_PASSWORD, ENGINES, launch, startServer, USER_PASSWORD, type Engine, type Server } from './harness'
import { clip, shot } from './media'
import { api, baseJpegs, folder, register, upload, withExifGps, type Account } from './photos_data'

const t = (key: MessageKey, params?: Record<string, string | number>) => translate('en', key, params)

const WIDTHS = [390, 800, 1280, 1680]
const HEIGHT = 800

let server: Server
let alice: Account
let shareToken = ''
let albumId = ''
let videoId = ''
let manyId = ''
let deepId = ''
const browsers = new Map<Engine, Browser>()

const json = (who: Account, path: string, body: unknown) =>
  api(server.url, path, { method: 'POST', token: who.token, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

beforeAll(async () => {
  server = await startServer({ MAPS_GOOGLE_API_KEY: 'FAKE_BROWSER_KEY' })
  for (const engine of ENGINES) browsers.set(engine, await launch(engine))
  const bases = await baseJpegs(browsers.get('chromium')!)
  alice = await register(server.url, 'alice', USER_PASSWORD)
  await register(server.url, 'bob', USER_PASSWORD)
  await folder(server.url, alice, 'Holiday')
  await upload(server.url, alice, 'notes.txt', Buffer.from('hello'), 'text/plain')
  const photos: string[] = []
  for (let i = 0; i < 3; i++) photos.push(await upload(server.url, alice, `paris-${i}.jpg`, withExifGps(bases[i], `2024:05:0${i + 1} 10:00:00`, 48.8566 + i * 0.0001, 2.3522), 'image/jpeg'))
  const scratch = mkdtempSync(join(tmpdir(), 'ch-r125-'))
  videoId = await upload(server.url, alice, 'film.webm', clip(scratch, 'film.webm', 'navy', 440), 'video/webm')
  rmSync(scratch, { recursive: true, force: true })
  await upload(server.url, alice, 'film.en.srt', Buffer.from('1\n00:00:01,000 --> 00:00:05,000\nHello\n'), 'application/x-subrip')
  manyId = await folder(server.url, alice, 'Many')
  for (let i = 0; i < 40; i++) await upload(server.url, alice, `line-${String(i).padStart(2, '0')}.txt`, Buffer.from('x'), 'text/plain', manyId)
  for (const name of ['Projects for the whole family 2026', 'The garden behind the old house', 'Plans, drawings and offers 2025', 'Photographs sent by the neighbours', 'The final version after the meeting']) deepId = await folder(server.url, alice, name, deepId || null)
  const binned = await upload(server.url, alice, 'old-list.txt', Buffer.from('x'), 'text/plain')
  expect((await api(server.url, `/files/${binned}`, { method: 'DELETE', token: alice.token })).ok).toBe(true)
  albumId = ((await (await json(alice, '/photos/albums', { name: 'Summer' })).json()) as { data: { id: string } }).data.id
  expect((await json(alice, `/photos/albums/${albumId}/items`, { file_ids: photos })).ok).toBe(true)
  const share = await json(alice, '/shares', { file_id: videoId, type: 'public' })
  shareToken = ((await share.json()) as { data: { token: string } }).data.token
  expect(shareToken).toBeTruthy()
  // The place and GPS are read in the background after the upload.
  for (let tries = 0; ; tries++) {
    const r = await api(server.url, '/photos/map', { token: alice.token })
    if (((await r.json()) as { data: { points: unknown[] } }).data.points.length === 3) break
    if (tries > 100) throw new Error('GPS not read')
    await Bun.sleep(100)
  }
}, 180_000)

afterAll(async () => {
  for (const browser of browsers.values()) await browser.close()
  server?.stop()
})

async function session(engine: Engine, width: number, height = HEIGHT, view: 'grid' | 'list' = 'list'): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browsers.get(engine)!.newContext({ locale: 'en-US', viewport: { width, height } })
  ctx.setDefaultTimeout(10_000)
  await ctx.route(
    (url) => !url.href.startsWith(server.url),
    (route) => (route.request().url().startsWith('https://maps.googleapis.com/') ? route.fulfill({ contentType: 'application/javascript', body: FAKE_SDK }) : route.abort()),
  )
  await ctx.addInitScript((v) => localStorage.setItem('files.view', v), view)
  expect((await ctx.request.post(server.url + '/api/v1/auth/login', { data: { identifier: alice.email, password: USER_PASSWORD } })).status()).toBe(200)
  const page = await ctx.newPage()
  if (engine === 'webkit') webkitPages.add(page)
  return { ctx, page }
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
// WebKit: this Mac's screen is locked and Playwright's WebKit then delivers mouse coordinates to the wrong place (even on a
// bare page), so there the events are dispatched on the element, as in r113.test.ts; what is measured is the same.
const webkitPages = new WeakSet<Page>()
const press = (target: Locator) => (webkitPages.has(target.page()) ? target.dispatchEvent('click') : target.click())
const doublePress = (target: Locator) => (webkitPages.has(target.page()) ? target.dispatchEvent('dblclick') : target.dblclick())
const pointAt = async (target: Locator) => void (webkitPages.has(target.page()) || (await target.hover()))
async function rightPress(target: Locator, at?: { x: number; y: number }): Promise<void> {
  const box = (await target.boundingBox())!
  const point = at ?? { x: box.x + Math.min(box.width / 2, 200), y: box.y + box.height / 2 }
  // Made by hand: Playwright's dispatchEvent('contextmenu') gives WebKit an event without the point.
  if (webkitPages.has(target.page())) await target.evaluate((e, p) => void e.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: p.x, clientY: p.y })), point)
  else await target.page().mouse.click(point.x, point.y, { button: 'right' })
}

const goto = (page: Page, path: string) => page.goto(server.url + path)
const settle = (page: Page) => page.waitForTimeout(500)

/**
 * Every element that is not part of a menu, with its box, and every scroll position; kept in the page to compare later.
 * `hovered`: a map pin, which grows and shows its name while the pointer is on it and stops when the menu takes the pointer.
 */
const remember = async (page: Page, hovered?: Locator) =>
  page.evaluate((pin) => {
    const outside = [...document.querySelectorAll('body *')].filter((e) => !e.closest('.floating, .toast-region, .spin, .pl-spin') && !pin?.contains(e))
    Object.assign(window, { __boxes: outside.map((e) => [e, JSON.stringify([e.getBoundingClientRect(), e.scrollLeft, e.scrollTop])]) })
  }, hovered ? await hovered.elementHandle() : null)
const moved = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __boxes: [Element, string][] }).__boxes
      .filter(([e, was]) => e.isConnected && JSON.stringify([e.getBoundingClientRect(), e.scrollLeft, e.scrollTop]) !== was)
      .map(([e, was]) => `${e.tagName}.${e.getAttribute('class')} ${was} -> ${JSON.stringify([e.getBoundingClientRect(), e.scrollLeft, e.scrollTop])}`)
      .slice(0, 5),
  )

interface Rect {
  x: number
  y: number
  width: number
  height: number
}
/** The open menu once its pop animation is over, and whether its middle is what the pointer would hit. */
async function measure(page: Page): Promise<{ box: Rect; onTop: boolean; view: { width: number; height: number }; scrolls: boolean }> {
  const menu = page.getByRole('menu')
  await menu.waitFor()
  return menu.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((a) => a.finished))
    const r = element.getBoundingClientRect()
    return {
      box: { x: r.x, y: r.y, width: r.width, height: r.height },
      onTop: element.contains(document.elementFromPoint(r.x + r.width / 2, r.y + Math.min(r.height / 2, 20))),
      view: { width: document.documentElement.clientWidth, height: window.innerHeight },
      scrolls: element.scrollHeight > element.clientHeight,
    }
  })
}

function expectInside({ box, view, onTop }: Awaited<ReturnType<typeof measure>>): void {
  expect({ left: box.x >= -0.5, top: box.y >= -0.5, right: box.x + box.width <= view.width + 0.5, bottom: box.y + box.height <= view.height + 0.5, onTop, box }).toEqual({ left: true, top: true, right: true, bottom: true, onTop: true, box })
}
function expectBeside(box: Rect, opener: Rect): void {
  const gap = Math.max(box.y - (opener.y + opener.height), opener.y - (box.y + box.height))
  const overlap = Math.min(box.x + box.width, opener.x + opener.width) - Math.max(box.x, opener.x)
  expect({ beside: gap >= -0.5 && gap <= 12, overlaps: overlap > 0, menu: box, button: opener }).toEqual({ beside: true, overlaps: true, menu: box, button: opener })
}

/** Where the menu opens from: a button that is clicked, or an element that is right-clicked. */
type From = { click: Locator } | { context: Locator; at?: { x: number; y: number } }
interface Case {
  name: string
  widths?: number[]
  grid?: boolean
  /** The opener changes its own look under the pointer (a map pin). */
  hoverZooms?: boolean
  /** Brings the screen to the state right before the menu opens. */
  open: (page: Page, width: number) => Promise<From>
}

async function drive(page: Page): Promise<void> {
  await goto(page, '/files')
  await page.locator('.lrow, .tile').first().waitFor()
}
async function item(page: Page, name: string): Promise<From> {
  await drive(page)
  const more = button(page, t('files.actions', { name }))
  const entry = page.locator('.lrow, .tile').filter({ hasText: name })
  await pointAt(entry)
  // A tile on a phone has no button until it is selected.
  if (page.viewportSize()!.width < PHONE && (await entry.getAttribute('class'))!.includes('tile')) await press(entry.locator('.tick'))
  await selectByMenu(page, () => press(more))
  return { click: more }
}
/** Opening an item's menu selects the item; the selection bar that brings is not the menu moving things, so it is opened once before. */
async function selectByMenu(page: Page, open: () => Promise<void>): Promise<void> {
  await open()
  await page.getByRole('menu').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('menu').waitFor({ state: 'detached' })
}
async function preview(page: Page): Promise<void> {
  await goto(page, '/files')
  const row = page.locator('.lrow').filter({ hasText: 'film.webm' })
  await row.waitFor()
  // A tap opens on a phone; elsewhere a double click would miss once the selection bar has moved the list.
  if (page.viewportSize()!.width < PHONE) await press(row)
  else {
    await row.focus()
    await page.keyboard.press('Enter')
  }
  await paused(page)
}
async function paused(page: Page): Promise<void> {
  await page.locator('video').waitFor()
  await page.waitForFunction(() => (document.querySelector('video')?.readyState ?? 0) >= 1)
  await page.evaluate(() => document.querySelector('video')!.pause())
}
async function admin(page: Page): Promise<void> {
  await goto(page, '/admin')
  await page.getByRole('textbox', { name: t('pw.title') }).fill(ADMIN_PASSWORD)
  await press(button(page, t('pw.go')))
  await button(page, t('ad.more', { name: 'bob' })).waitFor()
}
async function timeline(page: Page): Promise<void> {
  await goto(page, '/photos')
  await page.locator('.ph img').first().waitFor()
}
async function map(page: Page): Promise<void> {
  await timeline(page)
  await press(page.getByRole('radio', { name: t('view.map'), exact: true }))
  await press(button(page, t('map.turn_on')))
  await page.locator('.mp-pins .mp-pin').first().waitFor()
  await page.locator('.mp-chip.loading').waitFor({ state: 'detached' })
}

const PHONE = 700
const CASES: Case[] = [
  { name: 'Drive Upload button', open: async (page) => (await drive(page), { click: button(page, t('upload.menu')) }) },
  { name: 'Drive Sort button', open: async (page) => (await drive(page), { click: button(page, t('files.sort_by')) }) },
  { name: 'Drive list row "..."', open: (page) => item(page, 'notes.txt') },
  { name: 'Drive folder row "..." (with colours)', open: (page) => item(page, 'Holiday') },
  { name: 'Drive tile "..."', grid: true, open: (page) => item(page, 'Holiday') },
  { name: 'Drive item right-click', widths: WIDTHS.filter((w) => w >= PHONE), open: async (page) => {
    await drive(page)
    const row = page.locator('.lrow').filter({ hasText: 'notes.txt' })
    await selectByMenu(page, () => rightPress(row))
    return { context: row }
  } },
  {
    name: 'Drive empty area right-click',
    widths: WIDTHS.filter((w) => w >= PHONE),
    open: async (page, width) => (await drive(page), { context: page.locator('.scroller'), at: { x: width / 2, y: 700 } }),
  },
  // a phone and a narrow tablet have a Back button there instead
  { name: 'Breadcrumb "..."', widths: WIDTHS.filter((w) => w >= 1280), open: async (page) => (await goto(page, `/files/${deepId}`), { click: button(page, t('files.breadcrumb_more')) }) },
  { name: 'Trash row "..."', open: async (page) => (await goto(page, '/trash'), { click: button(page, t('files.actions', { name: 'old-list.txt' })) }) },
  { name: 'Albums New Album button', open: async (page) => (await goto(page, '/photos/albums'), { click: page.locator('button.btn.primary[aria-haspopup=menu]') }) },
  { name: 'Album card "..."', open: async (page) => {
    await goto(page, '/photos/albums')
    const more = button(page, t('files.actions', { name: 'Summer' }))
    await pointAt(page.locator('.acard-w'))
    return { click: more }
  } },
  { name: 'Album page "..."', open: async (page) => (await goto(page, `/photos/albums/${albumId}`), await page.locator('.ph img').first().waitFor(), { click: page.locator('button.ibtn[aria-haspopup=menu]') }) },
  { name: 'Largest files row "..."', open: async (page) => (await goto(page, '/photos/library/largest'), { click: button(page, t('files.actions', { name: 'paris-0.jpg' })) }) },
  { name: 'Administration Sort button', open: async (page) => (await admin(page), { click: page.getByRole('button', { name: new RegExp(`^${t('ad.sort')}`) }) }) },
  { name: 'Administration member "..."', open: async (page) => (await admin(page), { click: button(page, t('ad.more', { name: 'bob' })) }) },
  { name: 'Administration member right-click', open: async (page) => (await admin(page), { context: page.locator('li.au-row').filter({ has: button(page, t('ad.more', { name: 'bob' })) }) }) },
  { name: 'Photos selection "More"', open: async (page) => {
    await timeline(page)
    await pointAt(page.locator('.ph').first())
    await press(page.locator('.ph .tk').first())
    return { click: button(page, t('photos.more')) }
  } },
  { name: 'Photo viewer "..."', open: async (page) => {
    await timeline(page)
    const photo = page.locator('.ph').first()
    await (page.viewportSize()!.width < PHONE ? press(photo) : doublePress(photo))
    return { click: page.locator('.lightbox button[aria-haspopup=menu]') }
  } },
  { name: 'Map pin right-click', hoverZooms: true, open: async (page) => (await map(page), { context: page.locator('.mp-pins .mp-pin').first() }) },
  { name: 'Map selection "More"', open: async (page) => {
    await map(page)
    const photo = page.locator('.ag-t').first()
    await pointAt(photo)
    await press(photo.locator('.tk'))
    return { click: button(page, t('photos.more')) }
  } },
  { name: 'Player speed', widths: WIDTHS.filter((w) => w >= PHONE), open: async (page) => (await preview(page), { click: button(page, t('pl.speed')) }) },
  { name: 'Player subtitles', open: async (page) => (await preview(page), { click: button(page, t('pl.subs')) }) },
  { name: 'Player More (phone)', widths: [390], open: async (page) => (await preview(page), { click: button(page, t('pl.more')) }) },
  { name: 'Public link player speed', widths: WIDTHS.filter((w) => w >= PHONE), open: async (page) => (await goto(page, `/s/${shareToken}`), await paused(page), { click: button(page, t('pl.speed')) }) },
  { name: 'Public link player subtitles or More', open: async (page, width) => {
    await goto(page, `/s/${shareToken}`)
    await paused(page)
    return { click: button(page, t(width < PHONE ? 'pl.more' : 'pl.subs')) }
  } },
]

describe.each([...ENGINES])('menus in %s', (engine) => {
  for (const width of WIDTHS) {
    for (const menuCase of CASES.filter((c) => !c.widths || c.widths.includes(width))) {
      test(`${width} px: ${menuCase.name}`, async () => {
        const { ctx, page } = await session(engine, width, HEIGHT, menuCase.grid ? 'grid' : 'list')
        try {
          const from = await menuCase.open(page, width)
          const target = 'click' in from ? from.click : from.context
          await target.waitFor()
          await target.scrollIntoViewIfNeeded()
          if (!('context' in from && from.at)) await pointAt(target)
          await settle(page)
          await remember(page, menuCase.hoverZooms ? target : undefined)
          const opener = (await target.boundingBox())!
          let point = { x: opener.x + Math.min(opener.width / 2, 200), y: opener.y + opener.height / 2 }
          if ('context' in from) {
            point = from.at ?? point
            await rightPress(target, point)
          } else await press(target)
          const menu = await measure(page)
          await shot(page, `${engine}-${width}-${menuCase.name.replace(/[^a-z]+/gi, '-')}`, 'R-125')
          expectInside(menu)
          if ('context' in from) {
            // A corner of the menu is at the point, or (no room on either side) the menu covers it.
            const near = (value: number, start: number, size: number) => value >= start - 12.5 && value <= start + size + 12.5
            expect({ x: near(point.x, menu.box.x, menu.box.width), y: near(point.y, menu.box.y, menu.box.height), menu: menu.box, point }).toEqual({ x: true, y: true, menu: menu.box, point })
          } else expectBeside(menu.box, opener)
          await page.waitForTimeout(200) // a focus that scrolls would have done so by now
          expect(await moved(page)).toEqual([])
          await page.keyboard.press('Escape')
          await page.getByRole('menu').waitFor({ state: 'detached' })
        } finally {
          await ctx.close()
        }
      }, 60_000)
    }
  }

  for (const width of WIDTHS) {
    test(`${width} px: the place card popover is inside the window, by the place name, and nothing moves`, async () => {
      const { ctx, page } = await session(engine, width)
      try {
        await timeline(page)
        const photo = page.locator('.ph').first()
        await (width < PHONE ? press(photo) : doublePress(photo))
        await page.locator('.lightbox').waitFor()
        await press(page.locator('.lightbox').getByRole('button', { name: t('photos.info'), exact: true }).filter({ visible: true }).first())
        const name = page.locator('.lightbox .mp-nmb')
        await name.waitFor()
        await name.scrollIntoViewIfNeeded()
        await settle(page)
        await remember(page)
        await press(name)
        const card = page.getByRole('dialog', { name: t('card.label') })
        await card.waitFor()
        await settle(page)
        const inside = await card.evaluate((el) => {
          const r = el.getBoundingClientRect()
          return r.x >= -0.5 && r.y >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + 20))
        })
        expect(inside).toBe(true)
        await shot(page, `${engine}-${width}-place-card`, 'R-125')
      } finally {
        await ctx.close()
      }
    }, 60_000)
  }

  test('a menu taller than the window scrolls inside it', async () => {
    const { ctx, page } = await session(engine, 390, 340)
    const from = await item(page, 'Holiday')
    await press((from as { click: Locator }).click)
    const menu = await measure(page)
    expectInside(menu)
    expect(menu.scrolls).toBe(true)
    await page.keyboard.press('End')
    expect(await page.getByRole('menuitem', { name: t('files.delete'), exact: true }).evaluate((e) => e === document.activeElement)).toBe(true)
    expectInside(await measure(page))
    await ctx.close()
  }, 60_000)

  test('it follows its button on resize; a right-click menu closes on resize and on scroll', async () => {
    const { ctx, page } = await session(engine, 1280)
    await drive(page)
    const upload = button(page, t('upload.menu'))
    await press(upload)
    await measure(page)
    for (const width of [900, 390, 1680]) {
      await page.setViewportSize({ width, height: HEIGHT })
      await settle(page)
      const menu = await measure(page)
      expectInside(menu)
      expectBeside(menu.box, (await upload.boundingBox())!)
    }
    await page.keyboard.press('Escape')

    await rightPress(page.locator('.lrow').filter({ hasText: 'notes.txt' }))
    await page.getByRole('menu').waitFor()
    await page.setViewportSize({ width: 1280, height: HEIGHT })
    await page.getByRole('menu').waitFor({ state: 'detached' })

    await page.setViewportSize({ width: 1280, height: 500 })
    await goto(page, `/files/${manyId}`)
    await rightPress(page.locator('.lrow').first())
    await page.getByRole('menu').waitFor()
    if (engine === 'webkit') await page.locator('.scroller').evaluate((e) => void (e.scrollTop += 300))
    else {
      await page.mouse.move(400, 300)
      await page.mouse.wheel(0, 300)
    }
    await page.getByRole('menu').waitFor({ state: 'detached' })
    await ctx.close()
  }, 60_000)

  test('arrows, Esc, click outside and focus return', async () => {
    const { ctx, page } = await session(engine, 1280)
    await drive(page)
    const upload = button(page, t('upload.menu'))
    const focused = () => page.evaluate(() => document.activeElement?.textContent ?? '')
    await press(upload)
    await measure(page)
    expect(await focused()).toBe(t('upload.files'))
    await page.keyboard.press('ArrowDown')
    expect(await focused()).toBe(t('upload.folder'))
    await page.keyboard.press('Escape')
    await page.getByRole('menu').waitFor({ state: 'detached' })
    expect(await upload.evaluate((e) => e === document.activeElement)).toBe(true)
    await press(upload)
    if (engine === 'webkit') await page.locator('.scroller').dispatchEvent('pointerdown')
    else await page.mouse.click(400, 500)
    await page.getByRole('menu').waitFor({ state: 'detached' })
    await ctx.close()
  }, 60_000)

  test('a menu inside the preview dialog works, and Esc closes only the menu', async () => {
    const { ctx, page } = await session(engine, 1280)
    await preview(page)
    const speed = button(page, t('pl.speed'))
    await press(speed)
    await page.getByRole('menu').waitFor()
    await page.keyboard.press('Escape')
    await page.getByRole('menu').waitFor({ state: 'detached' })
    await page.waitForTimeout(300)
    expect(await page.locator('dialog[open]').count()).toBe(1)
    expect(await speed.evaluate((e) => e === document.activeElement)).toBe(true)
    await press(speed)
    await press(page.getByRole('menuitemradio', { name: '1.5×' }))
    expect(await page.evaluate(() => document.querySelector('video')!.playbackRate)).toBe(1.5)
    await ctx.close()
  }, 60_000)

  test('the phone selection bar actions (not a menu) stay at the bottom of the window', async () => {
    const { ctx, page } = await session(engine, 390)
    await drive(page)
    await selectByMenu(page, () => press(button(page, t('files.actions', { name: 'notes.txt' }))))
    const acts = (await page.locator('.selbar .acts').boundingBox())!
    expect(acts.x).toBeGreaterThanOrEqual(0)
    expect(acts.x + acts.width).toBeLessThanOrEqual(390)
    expect(acts.y + acts.height).toBeLessThanOrEqual(HEIGHT)
    expect(acts.y).toBeGreaterThan(HEIGHT / 2)
    await ctx.close()
  }, 60_000)
})
