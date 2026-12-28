// R-125(c) the layout faults of Drive and Shared that can be measured: the current folder stays readable, phone rows and
// tiles keep their places, selecting moves nothing, dialogs are sheets on a phone, Cmd/Ctrl+A selects the items.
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
const DEEP = ['Family documents and insurance papers', 'Contracts and warranties for the house', 'Kitchen appliances bought since the move']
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

describe.each([...ENGINES])('Drive and Shared layout in %s', (engine) => {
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
