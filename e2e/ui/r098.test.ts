// R-098 marquee box selection in the icon view, in a real browser against the real server.
// Chromium only: WebKit launches but its synthesized mouse is not usable on this machine. Drags that start on a tile (R-085), the click on empty space (R-086) and the OS file drop
// keep their tests in files_area.test.ts, which must stay green next to this file.
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import type { Browser, BrowserContext, Page } from 'playwright-core'
import { translate } from '../../ui/src/i18n/locale'
import { launch, startServer, USER_PASSWORD, type Server } from './harness'
import { shot } from './media'
import { folder, register, upload, type Account } from './photos_data'

let server: Server
let browser: Browser
let alice: Account
let seq = 0

beforeAll(async () => {
  server = await startServer()
  browser = await launch()
  alice = await register(server.url, 'alice', USER_PASSWORD)
})
const opened: BrowserContext[] = []
afterEach(async () => {
  for (const c of opened.splice(0)) await c.close().catch(() => undefined)
})
afterAll(async () => {
  await browser?.close()
  server?.stop()
})

/** A folder with `count` files named file-00, file-01, ... shown as an icon grid at desktop width (5 columns, 800 px high). */
async function scene(count: number, touch = false): Promise<Page> {
  const parent = await folder(server.url, alice, `Marquee ${++seq}`)
  for (let i = 0; i < count; i++) await upload(server.url, alice, `file-${String(i).padStart(2, '0')}.txt`, Buffer.from('x'), 'text/plain', parent)
  const ctx = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 }, hasTouch: touch })
  ctx.setDefaultTimeout(10_000)
  opened.push(ctx)
  expect((await ctx.request.post(server.url + '/api/v1/auth/login', { data: { identifier: alice.email, password: USER_PASSWORD } })).status()).toBe(200)
  const page = await ctx.newPage()
  await page.goto(`${server.url}/files/${parent}`)
  await page.locator('.tile').first().waitFor()
  return page
}

const selectedNames = (page: Page) => page.locator('.tile[aria-selected="true"] .nm').allTextContents()
const centre = async (page: Page, index: number) => {
  const box = (await page.locator(`.tile[data-index="${index}"]`).boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box }
}
/** Empty space: the gap between the first and second column, level with the first row. */
const gap = async (page: Page) => {
  const first = (await centre(page, 0)).box
  const second = (await centre(page, 1)).box
  return { x: (first.x + first.width + second.x) / 2, y: first.y + 60 }
}
const names = (...indexes: number[]) => indexes.map((i) => `file-${String(i).padStart(2, '0')}.txt`)

describe('R-098 marquee selection', () => {
  test('a drag from empty space selects the tiles it touches, live; a plain drag replaces the selection', async () => {
    const page = await scene(30)
    await page.locator('.tile[data-index="0"]').click()
    const from = await gap(page)
    const to = await centre(page, 7) // row 1, column 2: the rectangle covers tiles 1, 2, 6, 7
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 8 })
    expect(await page.locator('.marquee').count()).toBe(1)
    expect((await selectedNames(page)).sort()).toEqual(names(1, 2, 6, 7))
    await shot(page, 'r098-marquee-light')
    await page.emulateMedia({ colorScheme: 'dark' })
    await shot(page, 'r098-marquee-dark')
    await page.mouse.up()
    expect((await selectedNames(page)).sort()).toEqual(names(1, 2, 6, 7))
    await page.locator('.marquee').waitFor({ state: 'detached' })
    expect(await page.locator('.scroller [role=status]').textContent()).toBe(translate('en', 'files.selected.other', { n: 4 }))
  })

  test.each(['Shift', 'Control'])('%s toggles against the selection held at press', async (key) => {
    const page = await scene(30)
    await page.locator('.tile[data-index="1"]').click()
    const from = await gap(page)
    const to = await centre(page, 7)
    await page.keyboard.down(key)
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 8 })
    await page.keyboard.up(key) // letting go mid-drag changes nothing
    await page.mouse.move(to.x + 2, to.y + 2)
    await page.mouse.up()
    expect((await selectedNames(page)).sort()).toEqual(names(2, 6, 7))
  })

  test('dragging below the bottom edge scrolls and selects tiles beyond the first screen', async () => {
    const page = await scene(60)
    const from = await gap(page)
    const scroller = (await page.locator('.scroller').boundingBox())!
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(from.x + 300, scroller.y + scroller.height + 30, { steps: 10 })
    await page.waitForTimeout(700) // held still: it keeps scrolling
    const scrolled = await page.locator('.scroller').evaluate((el) => el.scrollTop)
    expect(scrolled).toBeGreaterThan(300)
    expect(await page.locator('.selbar .count').textContent()).toBeTruthy()
    await page.mouse.up()
    const picked = await selectedNames(page)
    expect(picked.length).toBeGreaterThan(8)
    expect(picked.some((name) => Number(name.slice(5, 7)) >= 15)).toBe(true) // beyond the first screen (15 tiles)
  })

  test('Esc cancels and restores the previous selection; the release does not clear it; a second Esc does', async () => {
    const page = await scene(30)
    await page.locator('.tile[data-index="0"]').click()
    const from = await gap(page)
    const to = await centre(page, 7)
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 6 })
    expect(await selectedNames(page)).toHaveLength(4)
    await page.keyboard.press('Escape')
    expect(await selectedNames(page)).toEqual(names(0))
    await page.locator('.marquee').waitFor({ state: 'detached' })
    await page.mouse.move(to.x + 40, to.y + 40, { steps: 3 }) // the cancelled drag stays cancelled
    await page.mouse.up()
    expect(await selectedNames(page)).toEqual(names(0))
    await page.keyboard.press('Escape')
    expect(await selectedNames(page)).toEqual([])
  })

  test('3 px of movement is still a click on empty space and clears the selection; 5 px starts a marquee', async () => {
    const page = await scene(30)
    await page.locator('.tile[data-index="0"]').click()
    const from = await gap(page)
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(from.x + 3, from.y)
    expect(await page.locator('.marquee').count()).toBe(0)
    await page.mouse.up()
    expect(await selectedNames(page)).toEqual([])

    await page.locator('.tile[data-index="0"]').click()
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(from.x + 5, from.y, { steps: 2 })
    expect(await page.locator('.marquee').count()).toBe(1)
    await page.mouse.up()
  })

  test('list view: a press on a row starts no marquee (the row is dragged, R-085); the box starts in the gutter (r105.test.ts)', async () => {
    const page = await scene(3)
    await page.getByRole('button', { name: translate('en', 'files.view.list'), exact: true }).click()
    await page.locator('.lrow').first().waitFor()
    const row = (await page.locator('.lrow').nth(1).boundingBox())!
    await page.mouse.move(row.x + row.width / 2, row.y + 28)
    await page.mouse.down()
    await page.mouse.move(row.x + 50, row.y + 120, { steps: 6 })
    expect(await page.locator('.marquee').count()).toBe(0)
    await page.mouse.up()
  })

  test('a pen drag from empty space draws the marquee like a mouse', async () => {
    const page = await scene(30)
    const cdp = await page.context().newCDPSession(page)
    const from = await gap(page)
    const to = await centre(page, 7)
    const pen = (type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', x: number, y: number) =>
      cdp.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, pointerType: 'pen' })
    await pen('mousePressed', from.x, from.y)
    for (let i = 1; i <= 8; i++) await pen('mouseMoved', from.x + ((to.x - from.x) * i) / 8, from.y + ((to.y - from.y) * i) / 8)
    expect(await page.locator('.marquee').count()).toBe(1)
    expect((await selectedNames(page)).sort()).toEqual(names(1, 2, 6, 7))
    await pen('mouseReleased', to.x, to.y)
    expect((await selectedNames(page)).sort()).toEqual(names(1, 2, 6, 7))
  })

  test('touch: a swipe from empty space scrolls the view and draws no marquee', async () => {
    const page = await scene(60, true)
    const cdp = await page.context().newCDPSession(page)
    const from = await gap(page)
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y: number) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: from.x, y }] })
    await touch('touchStart', from.y + 400)
    for (let i = 1; i <= 10; i++) {
      await touch('touchMove', from.y + 400 - i * 35)
      expect(await page.locator('.marquee').count()).toBe(0)
    }
    await touch('touchEnd', 0)
    await page.waitForTimeout(300)
    expect(await page.locator('.scroller').evaluate((el) => el.scrollTop)).toBeGreaterThan(100)
    expect(await selectedNames(page)).toEqual([])
  })
})
