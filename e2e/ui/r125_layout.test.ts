// R-125(c) the layout faults of Drive and Shared that can be measured: the current folder stays readable, phone rows and
// tiles keep their places, selecting moves nothing, dialogs are sheets on a phone, Cmd/Ctrl+A selects the items.
// Settings and Storage: nothing is wider than the window, cards share one width, Esc closes one layer at a time.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import type { Browser, Locator, Page } from 'playwright-core'
import { translate } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { ENGINES, launch, startServer, USER_PASSWORD, type Engine, type Server } from './harness'
import { shot } from './media'
import { api, folder, register, upload, type Account } from './photos_data'

const t = (key: MessageKey, params?: Record<string, string | number>) => translate('en', key, params)

let server: Server
let alice: Account
let deepest = ''
let publicFolder = ''
const DEEP = ['Family documents and insurance papers', 'Contracts and warranties for the house', 'Kitchen appliances bought since the move', 'Dishwasher manuals and service receipts']
const browsers = new Map<Engine, Browser>()

beforeAll(async () => {
  server = await startServer()
  for (const engine of ENGINES) browsers.set(engine, await launch(engine))
  alice = await register(server.url, 'alice', USER_PASSWORD)
  let parent: string | null = null
  for (const name of DEEP) parent = await folder(server.url, alice, name, parent)
  deepest = parent!
  for (const name of ['receipt.txt', 'manual.txt']) await upload(server.url, alice, name, Buffer.from('x'), 'text/plain', deepest)
  for (const name of ['Archive', 'Holiday', 'Music', 'Taxes']) await folder(server.url, alice, name)
  const notes = await upload(server.url, alice, 'a note with quite a long name to share.txt', Buffer.from('x'), 'text/plain')
  const share = await api(server.url, '/shares', { method: 'POST', token: alice.token, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ file_id: notes }) })
  expect(share.ok).toBe(true)
  const link = await api(server.url, '/shares', { method: 'POST', token: alice.token, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ file_id: deepest, type: 'public' }) })
  publicFolder = ((await link.json()) as { data: { token: string } }).data.token
}, 120_000)

afterAll(async () => {
  for (const browser of browsers.values()) await browser.close()
  server?.stop()
})

async function open(engine: Engine, width: number, path: string, view: 'grid' | 'list' = 'list'): Promise<Page> {
  const ctx = await browsers.get(engine)!.newContext({ locale: 'en-US', viewport: { width, height: 800 } })
  ctx.setDefaultTimeout(10_000)
  await ctx.addInitScript((v) => {
    localStorage.setItem('files.view', v)
    localStorage.setItem('ch.hint.slide', '1') // the one-time touch hint takes a row of its own, by design
  }, view)
  expect((await ctx.request.post(server.url + '/api/v1/auth/login', { data: { identifier: alice.email, password: USER_PASSWORD } })).status()).toBe(200)
  const page = await ctx.newPage()
  await page.goto(server.url + path)
  await page.locator('.lrow, .tile, .rrow').first().waitFor()
  return page
}
const box = async (target: Locator) => (await target.boundingBox())!
// WebKit: with this Mac's screen locked, Playwright's WebKit delivers mouse coordinates to the wrong place, so its clicks
// are dispatched on the element (as in r113.test.ts).
const press = (engine: Engine, target: Locator) => (engine === 'webkit' ? target.dispatchEvent('click') : target.click())

/** A device with a finger: `pointer: coarse`, and the one-time slide hint not seen yet. */
async function openTouch(engine: Engine, width: number, path: string): Promise<Page> {
  const ctx = await browsers.get(engine)!.newContext({ locale: 'en-US', viewport: { width, height: 800 }, hasTouch: true })
  ctx.setDefaultTimeout(10_000)
  await ctx.addInitScript(() => localStorage.setItem('files.view', 'list'))
  expect((await ctx.request.post(server.url + '/api/v1/auth/login', { data: { identifier: alice.email, password: USER_PASSWORD } })).status()).toBe(200)
  const page = await ctx.newPage()
  await page.goto(server.url + path)
  await page.locator('.lrow').first().waitFor()
  return page
}
/** WebKit: see `press`. */
const tap = (engine: Engine, target: Locator) => (engine === 'webkit' ? target.dispatchEvent('click') : target.tap())

describe.each([...ENGINES])('Drive and Shared layout in %s', (engine) => {
  for (const width of [390, 800, 1100, 1280, 1440, 1680]) {
    test(`${width} px: four long folders deep, the current name has 140 px or its full width`, async () => {
      const page = await open(engine, width, `/files/${deepest}`)
      const name = page.locator('.crumbs .cur-name')
      await name.filter({ hasText: DEEP[3] }).waitFor()
      await page.waitForTimeout(300)
      const room = await name.evaluate((e) => ({ shown: e.clientWidth, full: e.scrollWidth }))
      expect(room.shown).toBeGreaterThanOrEqual(Math.min(140, room.full))
      const crumbs = await box(page.locator('.crumbs'))
      const current = await box(page.locator('.crumbs .cur'))
      expect(current.x + current.width).toBeLessThanOrEqual(crumbs.x + crumbs.width + 0.5)
      // No folder above is shown in a sliver: 80 px or its whole name.
      for (const link of await page.locator('.crumbs .crumb-part a:visible').all()) {
        const part = await link.evaluate((e) => ({ shown: e.clientWidth, full: e.scrollWidth }))
        expect(part.shown).toBeGreaterThanOrEqual(Math.min(80, part.full))
      }
      await shot(page, `${engine}-${width}-crumbs`, 'R-125')
      if (width >= 1100 && width < 1280) {
        await press(engine, page.locator('.crumbs').getByRole('button', { name: t('files.breadcrumb_more') }))
        expect(await page.getByRole('menuitem').allInnerTexts()).toEqual([t('nav.files'), ...DEEP.slice(0, 3)])
      }
      await page.context().close()
    }, 60_000)
  }

  for (const width of [1280, 1680]) {
    test(`${width} px: a public folder's rows stand under their header`, async () => sharedEdges(engine, width), 60_000)
  }
  for (const width of [390, 800]) {
    test(`${width} px: a public folder's card has equal margins`, async () => sharedEdges(engine, width), 60_000)
  }

  for (const width of [390, 800]) {
    test(`${width} px: a touch tap on the tick of a list row selects and does not open`, async () => {
      const page = await openTouch(engine, width, '/files')
      const row = page.locator('.lrow', { hasText: 'Archive' })
      const tick = row.locator('.cb')
      await tap(engine, tick)
      await page.locator('.selbar').waitFor()
      expect(page.url()).toBe(server.url + '/files')
      expect(await row.getAttribute('aria-selected')).toBe('true')
      expect(await tick.getAttribute('aria-label')).toBe(t('files.select_item', { name: 'Archive' }))
      await tap(engine, tick)
      await page.locator('.selbar').waitFor({ state: 'detached' })
      await tap(engine, row.locator('.rn-name'))
      await page.waitForURL((url) => url.pathname.startsWith('/files/'))
      await page.context().close()
    }, 60_000)
  }

  test('DR-20 and DR-21: an open search leaves the name an ellipsis, and a second Escape closes the field', async () => {
    const page = await open(engine, 700, `/files/${deepest}`)
    const search = page.locator('.bar .search input')
    await search.focus()
    await search.fill('manual')
    await page.waitForTimeout(400)
    for (const width of [700, 900, 1100]) {
      await page.setViewportSize({ width, height: 800 })
      await page.waitForTimeout(400)
      const nav = await box(page.locator('.crumbs'))
      const name = await box(page.locator('.crumbs .cur'))
      expect({ width, over: Math.max(0, Math.round(name.x + name.width - nav.x - nav.width)) }).toEqual({ width, over: 0 })
      // DR-22: at 700 px there is room for a piece of the folder glyph only, so the name and glyph are hidden.
      expect({ width, shown: await page.locator('.crumbs .cur').isVisible() }).toEqual({ width, shown: width >= 800 })
    }
    const focused = () => search.evaluate((e) => e === document.activeElement)
    await search.press('Escape')
    expect([await search.inputValue(), await focused()]).toEqual(['', true])
    await search.press('Escape')
    expect(await focused()).toBe(false)
    await page.waitForFunction(() => document.querySelector('.bar .search')!.getBoundingClientRect().width === 36)
  })

  test('390 px: the slide hint moves nothing, and an open menu stays at its button', async () => {
    const page = await openTouch(engine, 390, '/files')
    const row = page.locator('.lrow', { hasText: 'Music' })
    const before = await box(row)
    await tap(engine, page.locator('.lrow', { hasText: 'Archive' }).locator('.cb'))
    await page.locator('.sel-hint').waitFor()
    expect(await box(row)).toEqual(before)
    const more = row.getByRole('button', { name: t('files.actions', { name: 'Music' }) })
    await tap(engine, more)
    const menu = page.getByRole('menu')
    await menu.waitFor()
    await page.locator('.sel-hint').waitFor({ state: 'detached' })
    await menu.evaluate((e) => Promise.all(e.getAnimations({ subtree: true }).map((a) => a.finished)))
    const at = await box(more)
    const shown = await box(menu)
    // Right above or below the button, and whole inside the window.
    expect(Math.min(Math.abs(shown.y - (at.y + at.height)), Math.abs(at.y - (shown.y + shown.height)))).toBeLessThan(24)
    expect(shown.y >= 0 && shown.y + shown.height <= 800).toBe(true)
    await shot(page, `${engine}-390-select-menu`, 'R-125')
    await page.context().close()
  }, 60_000)

  for (const width of [390, 800, 1280, 1680]) {
    test(`${width} px: the folder you are in is named in full view, and nothing moves when an item is selected`, async () => {
      const page = await open(engine, width, `/files/${deepest}`)
      const crumbs = await box(page.locator('.crumbs'))
      const current = await box(page.locator('.crumbs .cur'))
      expect(current.width).toBeGreaterThanOrEqual(Math.min(140, crumbs.width - 48))
      expect(current.x + current.width).toBeLessThanOrEqual(crumbs.x + crumbs.width + 0.5)
      await shot(page, `${engine}-${width}-deep-folder`, 'R-125')

      const bar = await box(page.locator('.bar'))
      const name = page.locator('.lrow .rn-name').first()
      const before = await box(name)
      if (width < 700) await press(engine, page.getByRole('button', { name: t('files.actions', { name: 'manual.txt' }) }))
      else await press(engine, page.locator('.lrow').first())
      await page.locator('.selbar').waitFor()
      expect(await box(name)).toEqual(before)
      expect((await box(page.locator('.bar'))).height).toBe(bar.height)
      await page.context().close()
    }, 60_000)

    test(`${width} px: selecting a shared row moves neither the list nor its text`, async () => {
      const page = await open(engine, width, '/shared')
      const name = page.locator('.rrow .rname').first()
      const before = await box(name)
      // Cmd/Ctrl+A selects the rows of this list too, without a pointer.
      await page.keyboard.press('ControlOrMeta+a')
      await page.locator('.selbar').waitFor()
      expect(await box(name)).toEqual(before)
      await shot(page, `${engine}-${width}-shared-selected`, 'R-125')
      await page.context().close()
    }, 60_000)

    test(`${width} px: Cmd/Ctrl+A selects the items, not the text of the window`, async () => {
      const page = await open(engine, width, '/files')
      await page.keyboard.press('ControlOrMeta+a')
      await page.locator('.selbar').waitFor()
      expect(await page.locator('.lrow[aria-selected=true]').count()).toBe(await page.locator('.lrow').count())
      expect(await page.evaluate(() => window.getSelection()!.toString())).toBe('')
      await page.context().close()
    }, 60_000)
  }

  test('390 px: each list row keeps its "..." button, and there is no Color column', async () => {
    const page = await open(engine, 390, '/files')
    expect(await page.locator('.lhead .col-color').isVisible()).toBe(false)
    for (const row of await page.locator('.lrow').all()) {
      const outer = await box(row)
      const more = await box(row.locator('.more'))
      expect(more.y >= outer.y && more.y + more.height <= outer.y + outer.height).toBe(true)
      expect(more.x + more.width).toBeLessThanOrEqual(390)
    }
    await shot(page, `${engine}-390-list`, 'R-125')
    await page.context().close()
  }, 60_000)

  test('390 px: the grid has three columns, and a dialog is a sheet at the bottom edge', async () => {
    const page = await open(engine, 390, '/files', 'grid')
    const tiles = await Promise.all((await page.locator('.tile').all()).slice(0, 4).map(box))
    expect(tiles.map((tile) => tile.y === tiles[0].y)).toEqual([true, true, true, false])
    await shot(page, `${engine}-390-grid`, 'R-125')
    await press(engine, page.locator('.tile .tick').first())
    await press(engine, page.locator('.selbar').getByRole('button', { name: t('files.move'), exact: true }))
    const dialog = page.getByRole('dialog')
    await dialog.waitFor()
    await dialog.evaluate((element) => Promise.all(element.getAnimations().map((a) => a.finished)))
    const sheet = await box(dialog)
    expect({ x: sheet.x, width: sheet.width, bottom: Math.round(sheet.y + sheet.height) }).toEqual({ x: 0, width: 390, bottom: 800 })
    await shot(page, `${engine}-390-sheet`, 'R-125')
    await page.context().close()
  }, 60_000)
})

/** The header row (from 700 px) and the rows are one card: the same left and right edges. */
async function sharedEdges(engine: Engine, width: number) {
  const ctx = await browsers.get(engine)!.newContext({ locale: 'en-US', viewport: { width, height: 800 } })
  ctx.setDefaultTimeout(10_000)
  const page = await ctx.newPage()
  await page.goto(`${server.url}/s/${publicFolder}`)
  await page.locator('.sf .rrow').first().waitFor()
  const rows = await box(page.locator('.sf .virtual'))
  const row = await box(page.locator('.sf .rrow').first())
  expect([row.x, row.width]).toEqual([rows.x, rows.width])
  if (width >= 700) {
    const head = await box(page.locator('.sf-columns > div'))
    expect([rows.x, rows.width]).toEqual([head.x, head.width])
  } else expect([rows.x, rows.x + rows.width]).toEqual([16, width - 16])
  await shot(page, `${engine}-${width}-public-folder`, 'R-125')
  await ctx.close()
}

/** What the box says about ffmpeg on a computer it has a download for: the publisher and the license are whole sentences. */
const PUBLISHER = 'the FFmpeg builds published by an independent maintainer at https://github.com/eugeneware/ffmpeg-static/releases'
const LICENSE = 'GPL version 3 or later, with the source code offered at https://ffmpeg.org/download.html'

async function openSettings(engine: Engine, width: number, path: '/settings' | '/settings/media' | '/storage' = '/settings'): Promise<Page> {
  const ctx = await browsers.get(engine)!.newContext({ locale: 'en-US', viewport: { width, height: 800 } })
  ctx.setDefaultTimeout(10_000)
  await ctx.route('**/api/v1/media/capabilities', async (route) => {
    const response = await route.fetch()
    const body = await response.json()
    body.data.install = { available: true, phase: 'idle', version: '7.1', license: LICENSE, publisher: PUBLISHER, size_bytes: 48_000_000, last_error: null, message: '' }
    body.data.ffmpeg.source = 'system'
    await route.fulfill({ response, json: body })
  })
  expect((await ctx.request.post(server.url + '/api/v1/auth/login', { data: { identifier: alice.email, password: USER_PASSWORD } })).status()).toBe(200)
  const page = await ctx.newPage()
  await page.goto(server.url + path)
  await page.locator({ '/settings': '#photos .cell', '/settings/media': '.groups .cell', '/storage': '.scard' }[path]).first().waitFor()
  return page
}
/** How far the screen can be pushed sideways, in px. */
const overflow = (page: Page) => page.locator('.content').evaluate((element) => element.scrollWidth - element.clientWidth)
const cardWidths = (page: Page) => page.locator('.page .cell-list').evaluateAll((cards) => [...new Set(cards.map((card) => Math.round(card.getBoundingClientRect().width)).filter((width) => width > 0))])

async function fits(page: Page) {
  expect(await overflow(page)).toBe(0)
  expect(await cardWidths(page)).toHaveLength(1)
  // No explanation is squeezed into a sliver by the control beside it.
  const widths = await page.locator('.page .cell p.cap').evaluateAll((lines) => lines.map((line) => line.getBoundingClientRect().width))
  expect(Math.min(...widths.filter((w) => w > 0))).toBeGreaterThanOrEqual(60)
}

describe.each([...ENGINES])('Settings and Storage layout in %s', (engine) => {
  for (const width of [390, 800, 1280]) {
    test(`${width} px: Settings is not wider than the window, and its cards share one width`, async () => {
      const page = await openSettings(engine, width)
      await fits(page)
      expect((await box(page.locator('#photos .cell .grow-text').first())).width).toBeGreaterThanOrEqual(180)
      await shot(page, `${engine}-${width}-settings`, 'R-125')
      await page.context().close()
    }, 60_000)

    test(`${width} px: Video and Audio is not wider than the window, and its cards share one width`, async () => {
      const page = await openSettings(engine, width, '/settings/media')
      await page.getByText(PUBLISHER, { exact: false }).waitFor()
      await fits(page)
      await shot(page, `${engine}-${width}-settings-media`, 'R-125')
      await page.context().close()
    }, 60_000)
  }

  test('390 px: Storage is reached from Settings, keeps its tab marked and leads back', async () => {
    const page = await openSettings(engine, 390, '/storage')
    expect(await overflow(page)).toBe(0)
    expect(await page.locator('.tabs a[aria-current]').innerText()).toBe(t('nav.settings'))
    const back = page.locator('.settings-back')
    expect((await box(back)).height).toBeGreaterThanOrEqual(44)
    await shot(page, `${engine}-390-storage`, 'R-125')
    await press(engine, back)
    await page.waitForURL(server.url + '/settings')
    await page.context().close()
  }, 60_000)

  test('390 px: adding a phone number starts in the number field, and Escape closes the country list only', async () => {
    const page = await openSettings(engine, 390)
    await press(engine, page.locator('.cell.method', { hasText: t('auth.phone') }).getByRole('button', { name: t('account.add') }))
    const dialog = page.getByRole('dialog')
    const number = dialog.locator('input[type=tel]')
    await number.waitFor()
    await page.waitForFunction(() => document.activeElement?.getAttribute('type') === 'tel')
    await number.fill('2015550123')
    await press(engine, dialog.locator('.cc-btn'))
    await dialog.locator('.cc-panel input[type=search]').waitFor()
    await page.keyboard.press('Escape')
    await dialog.locator('.cc-panel').waitFor({ state: 'detached' })
    expect(await number.inputValue()).toBe('2015550123')
    await page.context().close()
  }, 60_000)
})
