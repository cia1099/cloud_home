// Photos mode (R-077) in a real browser: ~2000 generated JPEGs with EXIF dates, desktop and phone width.
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import { mkdirSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import type { Browser, BrowserContext, Page } from 'playwright-core'
import { LOCALES, translate, type Locale } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { api, baseJpegs, folder, register, upload, uploadLibrary, withExifDate, type Account } from './photos_data'
import { launch, startServer, USER_PASSWORD, type Server } from './harness'
import { MEDIA_DIR, shot } from './media'

const COUNT = Number(process.env.PHOTOS_COUNT ?? 2000)
const BROWSER_LANG: Record<Locale, string> = { en: 'en-US', 'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW' }
const DESKTOP = { width: 1280, height: 800 }
const PHONE = { width: 390, height: 844 }

let server: Server
let browser: Browser
let bases: Buffer[]
let alice: Account
let bob: Account
let trips: string
const t = (key: MessageKey, params?: Record<string, string | number>, locale: Locale = 'en') => translate(locale, key, params)

beforeAll(async () => {
  server = await startServer()
  browser = await launch()
  bases = await baseJpegs(browser)
  alice = await register(server.url, 'alice', USER_PASSWORD)
  bob = await register(server.url, 'bob', USER_PASSWORD)
  trips = await folder(server.url, alice, 'Trips')
  const family = await folder(server.url, alice, 'Family')
  await uploadLibrary(server.url, alice, bases, COUNT, [null, trips, family, trips, null])
  await upload(server.url, alice, 'notes.txt', Buffer.from('not a photo'), 'text/plain')
  await upload(server.url, alice, 'clip.mp4', Buffer.from('not a video'), 'video/mp4')
  await upload(server.url, bob, 'BOB_SECRET.jpg', withExifDate(bases[0], '2030:01:01 00:00:00'), 'image/jpeg')
}, 600_000)

const opened: BrowserContext[] = []
afterEach(async () => {
  for (const c of opened.splice(0)) await c.close().catch(() => undefined)
})
afterAll(async () => {
  await browser?.close()
  server?.stop()
})

interface Opts {
  locale?: Locale
  scheme?: 'light' | 'dark'
  size?: { width: number; height: number }
  phone?: boolean
  who?: Account
  record?: string
}

async function open(o: Opts = {}): Promise<{ ctx: BrowserContext; page: Page; errors: string[] }> {
  const size = o.size ?? DESKTOP
  const ctx = await browser.newContext({
    locale: BROWSER_LANG[o.locale ?? 'en'],
    colorScheme: o.scheme ?? 'light',
    viewport: size,
    acceptDownloads: true,
    ...(o.phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
    ...(o.record && MEDIA_DIR ? { recordVideo: { dir: join(server.dir, 'video-' + o.record), size } } : {}),
  })
  ctx.setDefaultTimeout(15_000)
  opened.push(ctx)
  const login = await ctx.request.post(server.url + '/api/v1/auth/login', { data: { identifier: (o.who ?? alice).email, password: USER_PASSWORD } })
  expect(login.status()).toBe(200)
  const page = await ctx.newPage()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('status of 401') && errors.push(m.text()))
  return { ctx, page, errors }
}

const tiles = (page: Page) => page.locator('.ph[role="option"]')
const waitWall = async (page: Page) => {
  await tiles(page).first().waitFor()
  await page.waitForFunction(() => document.querySelectorAll('.ph img.in').length > 0)
}
async function swipeLeft(ctx: BrowserContext, page: Page): Promise<void> {
  const cdp = await ctx.newCDPSession(page)
  const y = PHONE.height / 2
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 330, y }] })
  for (let x = 300; x >= 40; x -= 40) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}
const scrollTop = (page: Page) => page.evaluate(() => document.querySelector('.pscroll')!.scrollTop)

async function keepVideo(ctx: BrowserContext, page: Page, name: string): Promise<void> {
  const video = page.video()
  await ctx.close()
  if (!video || !MEDIA_DIR) return
  mkdirSync(MEDIA_DIR, { recursive: true })
  renameSync(await video.path(), join(MEDIA_DIR, name + '.webm'))
}

/** The shell writes the remembered mode in an effect after the URL changes; a reload straight after the URL change would race it. */
const remembered = (page: Page, value: string) => page.waitForFunction((v) => localStorage.getItem('ch.mode') === v, value)

describe('desktop', () => {
  test('Drive | Photos switch, /photos route, remembered per device', async () => {
    const { ctx, page, errors } = await open()
    await page.goto(server.url + '/files')
    const mode = page.getByRole('group', { name: t('mode.label') })
    await mode.getByRole('button', { name: t('mode.photos') }).click()
    await page.waitForURL(/\/photos$/)
    await remembered(page, 'photos')
    await waitWall(page)
    expect(await mode.getByRole('button', { name: t('mode.photos') }).getAttribute('aria-pressed')).toBe('true')
    await page.goto(server.url + '/')
    await page.waitForURL(/\/photos$/)
    await mode.getByRole('button', { name: t('mode.drive') }).click()
    await page.waitForURL(/\/files/)
    await remembered(page, 'drive')
    await page.goto(server.url + '/')
    await page.waitForURL(/\/files/)
    expect(errors).toEqual([])
    await ctx.close()
  })

  test('wall: images only, own account only, justified rows, virtualized', async () => {
    const { ctx, page } = await open()
    await page.goto(server.url + '/photos')
    await waitWall(page)
    const boxes = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.ph[role="option"]')].map((e) => ({
        label: e.getAttribute('aria-label') ?? '',
        x: e.offsetLeft, y: e.offsetTop, w: e.offsetWidth, h: e.offsetHeight,
      })),
    )
    expect(boxes.length).toBeGreaterThan(10)
    expect(boxes.length).toBeLessThan(400)
    expect(boxes.every((b) => b.label.length > 0 && !/notes\.txt|clip\.mp4|BOB_SECRET/.test(b.label))).toBe(true)
    const rows = new Map<number, typeof boxes>()
    for (const b of boxes) rows.set(b.y, [...(rows.get(b.y) ?? []), b])
    for (const row of rows.values()) expect(new Set(row.map((b) => b.h)).size).toBe(1)
    const edges = [...rows.values()].map((r) => Math.max(...r.map((b) => b.x + b.w)))
    const edge = Math.max(...edges)
    expect(edges.filter((e) => edge - e <= 3).length).toBeGreaterThanOrEqual(edges.length / 2) // justified rows end at one edge; a day's last row may be short
    const html = await page.content()
    expect(html).not.toContain('BOB_SECRET')
    expect(await page.evaluate(() => document.querySelectorAll('.ph[role="option"]').length)).toBeLessThan(COUNT / 4)
    await ctx.close()
  })

  test('scrubber jumps far and the wall follows', async () => {
    const { ctx, page } = await open()
    await page.goto(server.url + '/photos')
    await waitWall(page)
    const first = await tiles(page).first().getAttribute('data-id')
    const bar = page.getByRole('slider', { name: t('photos.timeline') })
    const box = (await bar.boundingBox())!
    await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.6)
    await page.waitForFunction(() => document.querySelector('.pscroll')!.scrollTop > 2000)
    await page.waitForFunction((id) => document.querySelector('.ph[role="option"]')?.getAttribute('data-id') !== id, first)
    await page.waitForFunction(() => Number(document.querySelector('[role=slider]')?.getAttribute('aria-valuenow')) > 30)
    await ctx.close()
  })

  test('selection: tick, shift range, whole day, trash, then Escape', async () => {
    const { ctx, page } = await open()
    await page.goto(server.url + '/photos')
    await waitWall(page)
    await tiles(page).nth(0).locator('.tk').click()
    await page.getByText(t('photos.selected.one', { n: 1 })).waitFor()
    await tiles(page).nth(4).locator('.tk').click({ modifiers: ['Shift'] })
    await page.getByText(t('photos.selected.other', { n: 5 })).waitFor()
    await page.getByRole('button', { name: t('photos.deselect') }).click()
    await expect(page.locator('.selbar').count()).resolves.toBe(0)
    await page.locator('.ph-hdr').first().hover() // the day tick appears on hover
    await page.getByRole('checkbox', { name: /.+/ }).first().click()
    expect(await page.locator('.selbar .count').textContent()).toMatch(/\d+/)
    await tiles(page).nth(0).locator('.tk').click() // Escape works while a tile has the focus
    await page.keyboard.press('Escape')
    await expect(page.locator('.selbar').count()).resolves.toBe(0)
    await tiles(page).nth(0).locator('.tk').click()
    const name = await tiles(page).nth(0).getAttribute('aria-label')
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: t('photos.more') }).click()
    await page.getByRole('menuitem', { name: t('download.action') }).click()
    expect((await download).suggestedFilename().length).toBeGreaterThan(0)
    await page.getByRole('button', { name: t('photos.trash') }).click()
    await page.getByText(t('photos.trashed.one', { n: 1 })).waitFor()
    await page.waitForFunction((n) => ![...document.querySelectorAll('.ph')].some((e) => e.getAttribute('aria-label') === n), name)
    const list = (await (await api(server.url, '/trash', { token: alice.token })).json()) as { data: { items: unknown[] } }
    expect(list.data.items.length).toBe(1)
    await ctx.close()
    // put it back so the other tests keep a stable library
    const items = (list.data.items as { id: string }[])
    for (const i of items) await api(server.url, `/trash/${i.id}/restore`, { method: 'POST', token: alice.token })
  })

  test('Escape clears the selection after the day tick was clicked (B-012)', async () => {
    const { ctx, page } = await open()
    await page.goto(server.url + '/photos')
    await waitWall(page)
    await page.locator('.ph-hdr').first().hover() // the day tick appears on hover
    await page.getByRole('checkbox', { name: /.+/ }).first().click()
    await page.locator('.selbar').waitFor()
    await page.keyboard.press('Escape')
    await page.locator('.selbar').waitFor({ state: 'detached', timeout: 3000 })
    await ctx.close()
  })

  test('lightbox: arrows cross day boundaries and the loaded page, Escape and Back close', async () => {
    const { ctx, page, errors } = await open()
    await page.goto(server.url + '/photos')
    await waitWall(page)
    await tiles(page).first().dblclick()
    await page.waitForURL((u) => u.searchParams.has('p'))
    const lb = page.getByRole('dialog')
    await lb.waitFor()
    await page.waitForFunction(() => document.activeElement?.getAttribute('role') === 'dialog') // keys reach the viewer once it holds the focus
    const openId = () => new URL(page.url()).searchParams.get('p')!
    const seen = new Set<string>([openId()])
    const days = new Set<string>([new URL(page.url()).searchParams.get('d')!])
    for (let i = 0; i < 160; i++) {
      const was = openId()
      // an arrow press is ignored while the neighbour is still loading, so press again until the viewer moves
      for (let tries = 0; openId() === was; tries++) {
        expect(tries).toBeLessThan(100)
        await page.keyboard.press('ArrowRight')
        await page.waitForTimeout(100)
      }
      seen.add(openId())
      days.add(new URL(page.url()).searchParams.get('d')!)
    }
    expect(seen.size).toBe(161)
    expect(days.size).toBeGreaterThan(5)
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft')
    await page.getByRole('button', { name: t('photos.info') }).first().click()
    await page.getByRole('complementary', { name: t('photos.info') }).waitFor()
    await page.keyboard.press('Escape') // the first Escape closes the info panel, the second the viewer
    await page.getByRole('complementary', { name: t('photos.info') }).waitFor({ state: 'detached' })
    await page.keyboard.press('Escape')
    await page.waitForURL(/\/photos$/)
    await tiles(page).first().dblclick()
    await lb.waitFor()
    await page.goBack()
    await page.waitForURL(/\/photos$/)
    expect(errors).toEqual([])
    await ctx.close()
  })

  test('Show in Folder from the lightbox and from the selection bar lands in Drive at that folder', async () => {
    const { ctx, page } = await open()
    await page.goto(server.url + '/photos')
    await waitWall(page)
    const tile = page.locator('.ph[role="option"]').first()
    const label = (await tile.getAttribute('aria-label'))!
    await tile.locator('.tk').click()
    await page.getByRole('button', { name: t('photos.more') }).click()
    await page.getByRole('menuitem', { name: t('photos.show_in_folder') }).click()
    await page.waitForURL((u) => u.pathname.startsWith('/files'))
    await page.getByRole('option', { name: new RegExp(label.split(/[ ,]/)[0]) }).first().waitFor()
    await ctx.close()
  })

  test('live: an uploaded photo appears at the top and a deleted one disappears, without a reload', async () => {
    const { ctx, page } = await open()
    await page.goto(server.url + '/photos')
    await waitWall(page)
    const id = await upload(server.url, alice, 'LIVE_NEW.jpg', withExifDate(bases[1], '2031:05:05 05:05:05'), 'image/jpeg')
    await page.locator(`.ph[data-id="${id}"]`).waitFor()
    expect(await tiles(page).first().getAttribute('data-id')).toBe(id)
    expect((await api(server.url, `/files/${id}`, { method: 'DELETE', token: alice.token })).status).toBe(200)
    await page.locator(`.ph[data-id="${id}"]`).waitFor({ state: 'detached' })
    await ctx.close()
  })
})

describe('empty state', () => {
  test.each(LOCALES)('a new account sees the empty Photos state in %s', async (locale) => {
    const who = await register(server.url, `empty-${locale.toLowerCase()}`, USER_PASSWORD)
    const { ctx, page } = await open({ locale, who })
    await page.goto(server.url + '/photos')
    await page.getByText(t('photos.empty.title', undefined, locale)).waitFor()
    await shot(page, `R-077-empty-${locale}`)
    await ctx.close()
  })
})

describe('phone width', () => {
  test('tab bar switches modes; tap opens the lightbox; swipe steps it; long-press selects', async () => {
    const { ctx, page, errors } = await open({ phone: true, size: PHONE, record: 'phone' })
    await page.goto(server.url + '/files')
    await page.getByRole('link', { name: t('nav.photos') }).first().click()
    await page.waitForURL(/\/photos$/)
    await waitWall(page)
    await shot(page, 'R-077-phone-light')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await tiles(page).first().tap()
    await page.getByRole('dialog').waitFor()
    const before = page.url()
    await page.waitForFunction(() => document.querySelectorAll('.lb-slide').length === 2) // the newest photo has only an older neighbour, loaded
    await page.waitForTimeout(500) // a swipe that starts in the first instant after the tap closes the viewer instead (see plan/BUGS.md B-013)
    await swipeLeft(ctx, page) // the arrow buttons are hidden on a phone; the viewer is stepped by swiping
    await page.waitForFunction((u) => location.href !== u, before)
    await page.goBack()
    await waitWall(page)
    const target = (await tiles(page).nth(1).boundingBox())!
    await page.touchscreen.tap(target.x + 2, target.y + 2) // sanity: a tap is not a press
    await page.getByRole('dialog').waitFor()
    await page.goBack()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    const cdp = await ctx.newCDPSession(page)
    const p = (await tiles(page).nth(2).boundingBox())!
    const x = p.x + p.width / 2
    const y = p.y + p.height / 2
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await page.waitForTimeout(700)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.locator('.selbar .count', { hasText: t('photos.selected.one', { n: 1 }) }).waitFor()
    await shot(page, 'R-077-phone-selection')
    expect(errors).toEqual([])
    await keepVideo(ctx, page, 'R-077-phone')
  })

  test('dark scheme on a phone', async () => {
    const { ctx, page } = await open({ phone: true, size: PHONE, scheme: 'dark' })
    await page.goto(server.url + '/photos')
    await waitWall(page)
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    expect(bg).not.toBe('rgb(255, 255, 255)')
    await shot(page, 'R-077-phone-dark')
    await ctx.close()
  })
})

describe.each(LOCALES)('language %s', (locale) => {
  test.each(['light', 'dark'] as const)('desktop %s: Photos is translated and shows no raw keys', async (scheme) => {
    const { ctx, page } = await open({ locale, scheme, record: locale === 'en' && scheme === 'light' ? 'desktop' : undefined })
    await page.goto(server.url + '/photos')
    await waitWall(page)
    await page.getByRole('heading', { name: t('photos.title', undefined, locale) }).waitFor()
    await page.getByRole('button', { name: t('photos.upload', undefined, locale) }).waitFor()
    await page.getByRole('radiogroup', { name: t('zoom.label', undefined, locale) }).first().waitFor()
    expect(await page.locator('body').innerText()).not.toMatch(/\b(photos|mode|zoom)\.[a-z_]+/)
    expect(await page.locator('html').getAttribute('lang')).toBe(locale)
    await shot(page, `R-077-desktop-${scheme}-${locale}`)
    if (locale === 'en' && scheme === 'light') {
      await tiles(page).nth(3).dblclick()
      await page.getByRole('dialog').waitFor()
      await page.keyboard.press('ArrowRight')
      await page.waitForTimeout(500)
      await shot(page, 'R-077-lightbox-light')
      await keepVideo(ctx, page, 'R-077-desktop')
    } else await ctx.close()
  })
})

describe('performance (headless Chromium, software rendering, debug server)', () => {
  test('scroll the whole wall by wheel: frame times and JS heap', async () => {
    const { ctx, page } = await open({ size: DESKTOP })
    await page.goto(server.url + '/photos')
    await waitWall(page)
    const cdp = await ctx.newCDPSession(page)
    await cdp.send('Performance.enable')
    const heap = async () => {
      await cdp.send('HeapProfiler.collectGarbage')
      const m = (await cdp.send('Performance.getMetrics')).metrics
      const get = (n: string) => m.find((x) => x.name === n)!.value
      return { mb: get('JSHeapUsedSize') / 1048576, nodes: get('Nodes') }
    }
    const before = await heap()
    await page.evaluate(() => {
      const w = window as unknown as { __f: number[] }
      w.__f = []
      let last = performance.now()
      const tick = (now: number) => {
        w.__f.push(now - last)
        last = now
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    await page.mouse.move(600, 400)
    const height = await page.evaluate(() => document.querySelector('.pcanvas')!.getBoundingClientRect().height)
    const start = Date.now()
    let steps = 0
    let still = 0
    let last = -1
    while (steps < 1500 && still < 25) {
      await page.mouse.wheel(0, 600)
      await page.waitForTimeout(16)
      steps++
      const now = await scrollTop(page)
      still = now === last ? still + 1 : 0
      last = now
    }
    const seconds = (Date.now() - start) / 1000
    const frames: number[] = await page.evaluate(() => (window as unknown as { __f: number[] }).__f.slice(1))
    const sorted = [...frames].sort((a, b) => a - b)
    const q = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]
    const after = await heap()
    const result = {
      photos: COUNT, canvas_px: Math.round(height), scroll_seconds: +seconds.toFixed(1), frames: frames.length,
      frame_ms_p50: +q(0.5).toFixed(1), p95: +q(0.95).toFixed(1), p99: +q(0.99).toFixed(1), max: +sorted[sorted.length - 1].toFixed(1),
      over_33ms: frames.filter((f) => f > 33.4).length,
      heap_mb_before: +before.mb.toFixed(1), heap_mb_after: +after.mb.toFixed(1), dom_nodes_after: after.nodes,
    }
    console.log('PHOTOS_PERF ' + JSON.stringify(result))
    expect(await scrollTop(page)).toBeGreaterThan(10_000)
    expect(after.mb).toBeLessThan(150)
    expect(result.dom_nodes_after).toBeLessThan(20_000)
    await ctx.close()
  })
})
