// R-105 one selection model in every mode, in a real browser against the real server: Drive list and icon view, Photos By Date and By Place.
// (The Map split grid has its tests in r099.test.ts, next to its fake map provider.)
// Mouse: click, Cmd/Ctrl, Shift, empty click, Esc, the selection box with auto-scroll. Touch (390 px, CDP touch events): press and hold, slide, slide back, hold on a selected item, tap.
import { mkdirSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import type { Browser, BrowserContext, Page } from 'playwright-core'
import { translate } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { launch, startServer, USER_PASSWORD, type Server } from './harness'
import { MEDIA_DIR, shot } from './media'
import { baseJpegs, folder, register, upload, uploadLibrary, withExifDate, withExifGps, type Account } from './photos_data'

const t = (key: MessageKey, params?: Record<string, string | number>) => translate('en', key, params)
const selectedText = (n: number) => t(n === 1 ? 'photos.selected.one' : 'photos.selected.other', { n })
const driveSelectedText = (n: number) => t(n === 1 ? 'files.selected.one' : 'files.selected.other', { n })

let server: Server
let browser: Browser
let bases: Buffer[]
let alice: Account
let carol: Account
let seq = 0

// Five photos on one day and four on the next, both newer than the rest of the library: the top of the wall.
const DAY1 = '2026:01:15'
const DAY2 = '2026:01:10'

beforeAll(async () => {
  server = await startServer()
  browser = await launch()
  bases = await baseJpegs(browser)
  alice = await register(server.url, 'alice', USER_PASSWORD)
  carol = await register(server.url, 'carol', USER_PASSWORD)
  await uploadLibrary(server.url, alice, bases, 70, [null])
  for (let i = 0; i < 5; i++) await upload(server.url, alice, `day1-${i}.jpg`, withExifDate(bases[i], `${DAY1} 1${i}:00:00`), 'image/jpeg')
  for (let i = 0; i < 4; i++) await upload(server.url, alice, `day2-${i}.jpg`, withExifDate(bases[i + 5], `${DAY2} 1${i}:00:00`), 'image/jpeg')
  // Carol: eight photos in two cities, for By Place.
  for (let i = 0; i < 8; i++) {
    const [lat, lng] = i < 5 ? [48.8566 + i * 0.0001, 2.3522] : [35.6895 + i * 0.0001, 139.6917]
    await upload(server.url, carol, `c${i}.jpg`, withExifGps(bases[i], `2025:03:0${i + 1} 10:00:00`, lat, lng), 'image/jpeg')
  }
}, 180_000)

const opened: BrowserContext[] = []
afterEach(async () => {
  for (const c of opened.splice(0)) await c.close().catch(() => undefined)
})
afterAll(async () => {
  await browser?.close()
  server?.stop()
})

interface Opts {
  phone?: boolean
  who?: Account
  height?: number
  list?: boolean
  scheme?: 'light' | 'dark'
  /** Records the window to plan/media (only when E2E_MEDIA_DIR is set); finish with `keepVideo`. */
  record?: string
}
async function open(o: Opts = {}): Promise<Page> {
  const viewport = o.phone ? { width: 390, height: 844 } : { width: 1280, height: o.height ?? 800 }
  const ctx = await browser.newContext({
    locale: 'en-US',
    colorScheme: o.scheme ?? 'light',
    viewport,
    hasTouch: o.phone ?? false,
    ...(o.record && MEDIA_DIR ? { recordVideo: { dir: join(server.dir, 'video-' + o.record), size: viewport } } : {}),
  })
  ctx.setDefaultTimeout(15_000)
  opened.push(ctx)
  if (o.list) await ctx.addInitScript(() => localStorage.setItem('files.view', 'list'))
  const who = o.who ?? alice
  expect((await ctx.request.post(server.url + '/api/v1/auth/login', { data: { identifier: who.email, password: USER_PASSWORD } })).status()).toBe(200)
  return ctx.newPage()
}

async function keepVideo(page: Page, name: string): Promise<void> {
  const video = page.video()
  await page.context().close()
  if (!video || !MEDIA_DIR) return
  mkdirSync(join(MEDIA_DIR, 'R-105'), { recursive: true })
  renameSync(await video.path(), join(MEDIA_DIR, 'R-105', name + '.webm'))
}

/** One finger driven with CDP touch events, so the browser sees real touch pointers. */
async function finger(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: { x: number; y: number }[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points })
  let at = { x: 0, y: 0 }
  return {
    async down(to: { x: number; y: number }) {
      at = to
      await send('touchStart', [at])
    },
    /** Moves in small steps, a frame apart, like a finger. */
    async slide(to: { x: number; y: number }, steps = 10) {
      const from = at
      for (let i = 1; i <= steps; i++) {
        at = { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps }
        await send('touchMove', [at])
        await page.waitForTimeout(16)
      }
    },
    async up() {
      await send('touchEnd', [])
    },
    /** Press and hold for the hold time of the app (450 ms) with a margin. */
    async hold(to: { x: number; y: number }) {
      await this.down(to)
      await page.waitForTimeout(650)
    },
  }
}

const centre = async (locator: ReturnType<Page['locator']>) => {
  const b = (await locator.boundingBox())!
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, box: b }
}

// ---------------------------------------------------------------- Drive

/** A folder with `count` files file-00.txt .. and one folder "dest"; the list or icon view of it. */
async function driveScene(count: number, o: Opts = {}): Promise<Page> {
  const parent = await folder(server.url, alice, `Select ${++seq}`)
  await folder(server.url, alice, 'dest', parent)
  for (let i = 0; i < count; i++) await upload(server.url, alice, `file-${String(i).padStart(2, '0')}.txt`, Buffer.from('x'), 'text/plain', parent)
  const page = await open(o)
  await page.goto(`${server.url}/files/${parent}`)
  await page.locator(o.list ? '.lrow' : '.tile').first().waitFor()
  return page
}
const rows = (page: Page) => page.locator('.lrow[role="option"]')
const row = (page: Page, i: number) => page.locator(`.lrow[data-index="${i}"]`)
const driveCount = (page: Page) => page.locator('.selbar .count')
const selectedIndexes = (page: Page, item: '.lrow' | '.tile') => page.locator(`${item}[aria-selected="true"]`).evaluateAll((els) => els.map((e) => Number((e as HTMLElement).dataset.index)).sort((a, b) => a - b))
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)

describe('Drive list view (A), desktop', () => {
  test('click selects, Cmd/Ctrl adds, Shift takes a range, a double-click opens, the gutter and Esc clear', async () => {
    const page = await driveScene(30, { list: true })
    await row(page, 2).click()
    expect(await selectedIndexes(page, '.lrow')).toEqual([2])
    await row(page, 4).click({ modifiers: ['ControlOrMeta'] })
    expect(await selectedIndexes(page, '.lrow')).toEqual([2, 4])
    await row(page, 7).click({ modifiers: ['Shift'] })
    expect((await selectedIndexes(page, '.lrow')).length).toBeGreaterThan(3)
    await row(page, 3).click()
    expect(await selectedIndexes(page, '.lrow')).toEqual([3])
    // The gutter beside the rows is empty space: a click there clears.
    const r = (await row(page, 3).boundingBox())!
    await page.mouse.click(r.x - 6, r.y + 28)
    await page.locator('.selbar').waitFor({ state: 'detached' })
    await row(page, 3).click()
    await page.keyboard.press('Escape')
    await page.locator('.selbar').waitFor({ state: 'detached' })
    await row(page, 0).dblclick() // the folder "dest"
    await page.waitForURL(/\/files\/[^/]+\/[^/]+$|\/files\/[^/]+$/)
    expect(await page.locator('.crumbs .cur-name').textContent()).toBe('dest')
  })

  test('a box from the gutter selects the rows it touches, live; a drag on a row still moves files into a folder', async () => {
    const page = await driveScene(30, { list: true })
    const first = (await row(page, 2).boundingBox())!
    const x = first.x - 6
    await page.mouse.move(x, first.y + 28)
    await page.mouse.down()
    await page.mouse.move(x + 400, (await row(page, 5).boundingBox())!.y + 28, { steps: 8 }) // a true rectangle, though only its height counts in the list
    expect(await page.locator('.marquee').count()).toBe(1)
    expect(await selectedIndexes(page, '.lrow')).toEqual(range(2, 5))
    await shot(page, 'r105-drive-list-box-light', 'R-105')
    await page.mouse.up()
    await page.locator('.marquee').waitFor({ state: 'detached' })
    expect(await driveCount(page).textContent()).toBe(driveSelectedText(4))
    expect(await page.locator('.scroller [role=status]').textContent()).toBe(driveSelectedText(4))
    // Dragging a row is the R-085 move, not a box.
    await page.keyboard.press('Escape')
    await page.locator('.selbar').waitFor({ state: 'detached' })
    const name = 'file-03.txt'
    const source = await centre(page.locator('.lrow', { hasText: name }))
    const target = await centre(page.locator('.lrow', { hasText: 'dest' }))
    await page.mouse.move(source.x, source.y)
    await page.mouse.down()
    await page.mouse.move(source.x + 5, source.y - 20, { steps: 3 })
    expect(await page.locator('.marquee').count()).toBe(0) // the press was on a row: a file drag, no box
    await page.mouse.move(target.x, target.y, { steps: 10 })
    await page.mouse.up()
    await page.locator('.lrow', { hasText: name }).waitFor({ state: 'detached' })
    expect(await page.locator('.marquee').count()).toBe(0)
  })

  test('the box scrolls the list at the bottom edge and reaches rows not on screen; Esc cancels it, a second Esc clears', async () => {
    const page = await driveScene(80, { list: true, record: 'drive-list-box' })
    const scroller = page.locator('.scroller')
    const pane = (await scroller.boundingBox())!
    const first = (await row(page, 0).boundingBox())!
    const x = first.x - 6
    await page.mouse.move(x, first.y + 28)
    await page.mouse.down()
    await page.mouse.move(x + 400, pane.y + pane.height + 30, { steps: 10 }) // below the view: the speed ramps up while the pointer rests
    await page.waitForFunction(() => document.querySelector('.scroller')!.scrollTop > 600)
    await page.mouse.move(x + 400, pane.y + pane.height + 30)
    const mid = Number((await driveCount(page).textContent())!.split(' ')[0])
    expect(mid).toBeGreaterThan(20) // far more than fit on screen
    await shot(page, 'r105-drive-list-autoscroll-light', 'R-105')
    await page.keyboard.press('Escape') // the first Esc only cancels the box
    await page.locator('.selbar').waitFor({ state: 'detached' })
    await page.mouse.up()
    expect(await selectedIndexes(page, '.lrow')).toEqual([])
    // Release at the end of the content: everything between is selected, also the rows that were never rendered together.
    await scroller.evaluate((e) => (e.scrollTop = 0))
    await page.mouse.move(x, first.y + 28)
    await page.mouse.down()
    await page.mouse.move(x, pane.y + pane.height + 30, { steps: 10 })
    await page.waitForFunction(() => {
      const e = document.querySelector('.scroller')!
      return e.scrollTop + e.clientHeight >= e.scrollHeight - 2
    })
    await page.mouse.up()
    expect(await driveCount(page).textContent()).toStartWith(`${driveSelectedText(81)} · Select `)
    await keepVideo(page, 'drive-list-box')
  })
})

describe('Drive icon view (B), desktop', () => {
  test('a box from the gap selects, and it scrolls at the edge', async () => {
    const page = await driveScene(80)
    const a = await centre(page.locator('.tile[data-index="1"]'))
    const b = (await page.locator('.tile[data-index="2"]').boundingBox())!
    const pane = (await page.locator('.scroller').boundingBox())!
    const from = { x: (a.box.x + a.box.width + b.x) / 2, y: a.box.y + 60 } // the gap between two tiles
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(b.x + b.width / 2, pane.y + pane.height + 30, { steps: 10 }) // right over the next column: the box is as wide as one tile
    await page.waitForFunction(() => document.querySelector('.scroller')!.scrollTop > 900)
    await page.mouse.up()
    expect(Number((await driveCount(page).textContent())!.split(' ')[0])).toBeGreaterThanOrEqual(8) // one column of 8 rows or more: more than the 3 rows on screen
  })
})

describe('Drive on a phone: press and hold, then slide', () => {
  test('list: hold selects, slide selects the rows passed and shrinks back, a tap toggles, a hold on a selected row slides to deselect', async () => {
    const page = await driveScene(20, { phone: true, list: true })
    const touch = await finger(page)
    await touch.hold(await centre(row(page, 1)))
    expect(await selectedIndexes(page, '.lrow')).toEqual([1])
    await page.locator('.sel-hint').waitFor() // first use: the one-line hint
    expect(await page.locator('.sel-hint').textContent()).toBe(t('sel.hint_slide_items'))
    await shot(page, 'r105-phone-drive-hold-light', 'R-105')
    expect((await row(page, 1).locator('.rn-name').boundingBox())!.width).toBeGreaterThan(100) // the name keeps its column (R2)
    expect((await page.locator('.sel-hint').boundingBox())!.y).toBeGreaterThanOrEqual((await page.locator('.selbar').boundingBox())!.y + (await page.locator('.selbar .count').boundingBox())!.height) // the hint owns a row under the bar (R1)
    await touch.slide(await centre(row(page, 4))) // rows move under the bar; measure again
    expect(await selectedIndexes(page, '.lrow')).toEqual(range(1, 4))
    await touch.slide(await centre(row(page, 2)))
    expect(await selectedIndexes(page, '.lrow')).toEqual(range(1, 2))
    await touch.up()
    expect(await selectedIndexes(page, '.lrow')).toEqual(range(1, 2)) // release keeps the selection
    expect(await driveCount(page).textContent()).toBe(driveSelectedText(2))
    await row(page, 7).tap() // a tap adds one while selecting
    expect(await selectedIndexes(page, '.lrow')).toEqual([1, 2, 7])
    await touch.hold(await centre(row(page, 1))) // selected: the slide deselects
    await touch.slide(await centre(row(page, 2)))
    await touch.up()
    expect(await selectedIndexes(page, '.lrow')).toEqual([7])
    await row(page, 7).tap()
    await page.locator('.selbar').waitFor({ state: 'detached' }) // the last one off ends selecting
  })

  test('the last row scrolls clear of the floating actions, and the auto-scroll zone starts above them', async () => {
    const page = await driveScene(30, { phone: true, list: true })
    const touch = await finger(page)
    await touch.hold(await centre(row(page, 1)))
    await touch.up()
    await page.locator('.scroller').evaluate((e) => (e.scrollTop = e.scrollHeight))
    const actsTop = (await page.locator('.selbar .acts').boundingBox())!.y
    const last = (await row(page, 29).boundingBox())!
    expect(last.y + last.height).toBeLessThanOrEqual(actsTop) // R3
  })

  test('icon view: hold and slide across tiles in reading order', async () => {
    const page = await driveScene(20, { phone: true })
    const touch = await finger(page)
    await touch.hold(await centre(page.locator('.tile[data-index="1"]')))
    expect(await selectedIndexes(page, '.tile')).toEqual([1])
    await touch.slide(await centre(page.locator('.tile[data-index="2"]'))) // one column at 390 px: a tile per row; tile 3 lies under the floating actions, in no auto-scroll zone
    expect(await selectedIndexes(page, '.tile')).toEqual(range(1, 2))
    await touch.up()
    await shot(page, 'r105-phone-drive-icons-light', 'R-105')
  })

  test('the hint is shown once per device', async () => {
    const page = await driveScene(6, { phone: true, list: true })
    const touch = await finger(page)
    await touch.hold(await centre(row(page, 1)))
    await page.locator('.sel-hint').waitFor()
    await page.locator('.sel-hint button').click()
    await touch.up()
    await page.locator('.sel-hint').waitFor({ state: 'detached' })
    await row(page, 1).tap()
    await page.reload()
    await row(page, 2).waitFor()
    await touch.hold(await centre(row(page, 2)))
    await page.waitForTimeout(300)
    expect(await page.locator('.sel-hint').count()).toBe(0)
    await touch.up()
  })
})

// ---------------------------------------------------------------- Photos

const photos = (page: Page) => page.locator('.ph[role="option"]')
const on = (page: Page) => page.locator('.ph[aria-selected="true"]')
const ids = (page: Page) => page.locator('.ph[aria-selected="true"]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.id!).sort())
const waitWall = async (page: Page) => {
  await photos(page).first().waitFor()
  await page.waitForFunction(() => document.querySelectorAll('.ph img.in').length > 2)
}
const tile = (page: Page, name: string) => page.locator(`.ph[aria-label^="${name},"]`)
const count = (page: Page) => page.locator('.selbar .count')
/** The tiles (rendered ones) whose rectangle meets a viewport rectangle: what a box must have selected. */
const touching = (page: Page, a: { x: number; y: number }, b: { x: number; y: number }) =>
  page.evaluate(
    ([p, q]) => {
      const [l, r] = [Math.min(p.x, q.x), Math.max(p.x, q.x)]
      const [top, bottom] = [Math.min(p.y, q.y), Math.max(p.y, q.y)]
      return [...document.querySelectorAll<HTMLElement>('.ph[role="option"]')]
        .filter((e) => {
          const box = e.getBoundingClientRect()
          return box.left <= r && box.right >= l && box.top <= bottom && box.bottom >= top
        })
        .map((e) => e.dataset.id!)
        .sort()
    },
    [a, b] as const,
  )

describe('Photos By Date (C), desktop', () => {
  test('click selects, Cmd/Ctrl adds, Shift takes a range, a double-click opens, empty space and Esc clear', async () => {
    const page = await open()
    await page.goto(server.url + '/photos')
    await waitWall(page)
    await photos(page).nth(0).click()
    expect((await ids(page)).length).toBe(1)
    await photos(page).nth(2).click({ modifiers: ['ControlOrMeta'] })
    expect((await ids(page)).length).toBe(2)
    await photos(page).nth(6).click({ modifiers: ['Shift'] })
    expect((await ids(page)).length).toBeGreaterThanOrEqual(5)
    await photos(page).nth(1).click()
    expect((await ids(page)).length).toBe(1)
    const pane = (await page.locator('.pscroll').boundingBox())!
    const level = await centre(photos(page).nth(1))
    await page.mouse.click(pane.x + 8, level.y) // level with a row, in the page padding left of the photos
    await page.locator('.ph[aria-selected="true"]').first().waitFor({ state: 'detached' })
    await photos(page).nth(1).click()
    await count(page).click() // focus leaves the photos
    await page.keyboard.press('Escape') // Esc works wherever focus is
    await page.locator('.selbar').waitFor({ state: 'detached' })
    await photos(page).nth(0).dblclick()
    await page.getByRole('dialog').waitFor()
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({ state: 'detached' })
  })

  test('a box that starts on a photo selects the photos it touches, live, and fades on release', async () => {
    const page = await open({ record: 'photos-box' })
    await page.goto(server.url + '/photos')
    await waitWall(page)
    const from = await centre(photos(page).nth(0))
    const to = await centre(photos(page).nth(7))
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 8 })
    expect(await page.locator('.marquee').count()).toBe(1)
    const expected = await touching(page, from, to)
    expect(expected.length).toBeGreaterThan(2)
    expect(await ids(page)).toEqual(expected)
    await shot(page, 'r105-photos-box-light', 'R-105')
    await page.emulateMedia({ colorScheme: 'dark' })
    await shot(page, 'r105-photos-box-dark', 'R-105')
    await page.mouse.up()
    await page.locator('.marquee').waitFor({ state: 'detached' })
    expect(await count(page).textContent()).toBe(selectedText(expected.length))
    expect(await page.locator('.pwrap [role=status]').first().textContent()).toBe(selectedText(expected.length))
    await keepVideo(page, 'photos-box')
  })

  test('a press on a photo that does not move is a click, not a box', async () => {
    const page = await open()
    await page.goto(server.url + '/photos')
    await waitWall(page)
    const p = await centre(photos(page).nth(3))
    await page.mouse.move(p.x, p.y)
    await page.mouse.down()
    await page.mouse.move(p.x + 2, p.y + 1)
    await page.mouse.up()
    expect(await page.locator('.marquee').count()).toBe(0)
    expect((await ids(page)).length).toBe(1)
  })

  test('the box scrolls the wall at the bottom edge and keeps selecting the days it reaches; Esc cancels it', async () => {
    const page = await open()
    await page.goto(server.url + '/photos')
    await waitWall(page)
    const pane = (await page.locator('.pscroll').boundingBox())!
    const from = await centre(photos(page).nth(0))
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(from.x, pane.y + pane.height + 30, { steps: 10 })
    await page.waitForFunction(() => document.querySelector('.pscroll')!.scrollTop > 1500)
    expect(await count(page).textContent()).not.toBe(selectedText(1))
    await page.keyboard.press('Escape') // cancels the box: the selection returns to what it was at press (none)
    await page.locator('.selbar').waitFor({ state: 'detached' })
    await page.mouse.up()
    expect((await ids(page)).length).toBe(0)
    // The wall scrolled to its end: every day that was loaded between the press and the pointer is selected.
    await page.locator('.pscroll').evaluate((e) => (e.scrollTop = 0))
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(from.x, pane.y + pane.height + 30, { steps: 10 })
    await page.waitForFunction(() => {
      const e = document.querySelector('.pscroll')!
      return e.scrollTop + e.clientHeight >= e.scrollHeight - 2
    }, undefined, { timeout: 60_000 })
    // Held at the end of the wall: the days that were loaded on the way are selected (those scrolled past before they loaded contribute nothing, by design).
    const end = Number((await count(page).textContent())!.split(' ')[0])
    expect(end).toBeGreaterThan(30)
    await page.mouse.up()
    expect(await count(page).textContent()).toBe(selectedText(end))
  })

  test('a day tick selects the whole day; Cmd/Ctrl+A selects the day of the photo in focus, never the library', async () => {
    const page = await open()
    await page.goto(server.url + '/photos')
    await waitWall(page)
    await page.locator('.phdrs .ph-hdr').first().hover()
    await page.locator('.phdrs .ph-hdr .dtick').first().click()
    expect((await ids(page)).length).toBe(5)
    await page.locator('.phdrs .ph-hdr .dtick').first().click() // all selected: the tick clears the day
    expect((await ids(page)).length).toBe(0)
    await tile(page, 'day2-1.jpg').click()
    await page.keyboard.press('ControlOrMeta+a')
    expect(await count(page).textContent()).toStartWith(`${selectedText(4)} · `) // the four photos of the second day, not 79
    expect(await page.locator('.selbar button', { hasText: /select all/i }).count()).toBe(0)
  })
})

describe('Photos By Place (D), desktop', () => {
  test('a box that starts on a photo selects across the place sections', async () => {
    const page = await open({ who: carol, height: 1100 })
    await page.goto(server.url + '/photos')
    await page.getByRole('radio', { name: t('view.place'), exact: true }).click()
    await waitWall(page)
    await page.waitForFunction(() => document.querySelectorAll('.ph[role="option"]').length === 8)
    const from = await centre(photos(page).first())
    const to = await centre(photos(page).last())
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 10 })
    await page.mouse.up()
    expect(await count(page).textContent()).toBe(selectedText(8))
    await page.keyboard.press('Escape')
    await page.locator('.selbar').waitFor({ state: 'detached' })
  })
})

describe('Photos on a phone: press and hold, then slide', () => {
  test('hold selects, slide selects the range and shrinks back, the view does not scroll under the finger, a tap toggles, a hold on a selected photo slides to deselect', async () => {
    const page = await open({ phone: true, record: 'photos-phone-slide' })
    await page.goto(server.url + '/photos')
    await waitWall(page)
    const touch = await finger(page)
    await touch.hold(await centre(photos(page).nth(0)))
    expect((await ids(page)).length).toBe(1)
    expect(await page.locator('.sel-hint').textContent()).toBe(t('sel.hint_slide'))
    await shot(page, 'r105-phone-photos-hold-light', 'R-105')
    const bar = (await page.locator('.photos .bar .selbar').boundingBox())!
    expect((await page.locator('.sel-hint').boundingBox())!.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1) // R1: under the bar, not over it
    await touch.slide(await centre(photos(page).nth(4)))
    expect((await ids(page)).length).toBe(5)
    await touch.slide(await centre(photos(page).nth(2)))
    expect((await ids(page)).length).toBe(3)
    expect(await page.locator('.pscroll').evaluate((e) => e.scrollTop)).toBe(0) // the finger selects, the wall stays
    await touch.slide(await centre(photos(page).nth(5)))
    await shot(page, 'r105-phone-photos-slide-light', 'R-105')
    await touch.up()
    expect((await ids(page)).length).toBe(6)
    expect(await count(page).textContent()).toBe(selectedText(6))
    await page.locator('.pscroll').evaluate((e) => (e.scrollTop = 0))
    await photos(page).nth(7).tap() // while selecting a tap toggles
    expect((await ids(page)).length).toBe(7)
    await touch.hold(await centre(photos(page).nth(0))) // selected: the slide deselects
    await touch.slide(await centre(photos(page).nth(2)))
    await touch.up()
    expect((await ids(page)).length).toBe(4)
    await page.getByRole('button', { name: t('photos.done') }).click()
    await page.locator('.selbar').waitFor({ state: 'detached' })
    await keepVideo(page, 'photos-phone-slide')
  })

  test('sliding near the bottom edge scrolls the wall and keeps selecting', async () => {
    const page = await open({ phone: true })
    await page.goto(server.url + '/photos')
    await waitWall(page)
    const touch = await finger(page)
    const pane = (await page.locator('.pscroll').boundingBox())!
    await touch.hold(await centre(photos(page).nth(0)))
    await touch.slide({ x: pane.x + 40, y: pane.y + pane.height - 20 })
    await page.waitForFunction(() => document.querySelector('.pscroll')!.scrollTop > 400)
    const n = Number((await count(page).textContent())!.split(' ')[0])
    expect(n).toBeGreaterThan(8)
    await touch.up()
    expect(await count(page).textContent()).toBe(selectedText(n))
  })

  test('a second finger (pinch) ends the hold: nothing is selected', async () => {
    const page = await open({ phone: true })
    await page.goto(server.url + '/photos')
    await waitWall(page)
    const cdp = await page.context().newCDPSession(page)
    const a = await centre(photos(page).nth(0))
    const b = await centre(photos(page).nth(1))
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y, id: 1 }] })
    await page.waitForTimeout(150)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y, id: 1 }, { x: b.x, y: b.y, id: 2 }] })
    await page.waitForTimeout(700)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    expect((await ids(page)).length).toBe(0)
  })
})
