// R-124 in a real browser against the real server: the strip of small pictures in the photo viewer, in an album (in the
// album's own order), the timeline and a filtered view (Favorites), on desktop and phone: it holds that view's photos in
// that view's order, marks the open one and keeps it in view; a click jumps, the arrow keys step, Trash and Hide of the
// open photo and Undo keep it right. Then a library of 5,000 photos (really uploaded), with measurements.
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import type { Browser, BrowserContext, Page } from 'playwright-core'
import { t } from './chat_stub'
import { launch, startServer, USER_PASSWORD, type Server } from './harness'
import { listPhotos } from './collections_data'
import { shot } from './media'
import { api, baseJpegs, register, upload, uploadLibrary, withExifDate, type Account } from './photos_data'

let server: Server
let browser: Browser
let me: Account
let album: string
let chosen: string[]
const contexts: BrowserContext[] = []

const send = async (method: string, path: string, body: unknown): Promise<Response> => {
  const r = await api(server.url, path, { method, token: me.token, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${await r.text()}`)
  return r
}

beforeAll(async () => {
  server = await startServer()
  browser = await launch()
  me = await register(server.url, 'strip-owner', USER_PASSWORD)
  const bases = await baseJpegs(browser)
  const ids: string[] = []
  // two a day, so that the strip crosses many days
  for (let i = 0; i < 40; i++) {
    const day = String(Math.floor(i / 2) + 1).padStart(2, '0')
    ids.push(await upload(server.url, me, `P${String(i).padStart(2, '0')}.jpg`, withExifDate(bases[i % bases.length], `2026:03:${day} ${10 + (i % 2)}:00:00`), 'image/jpeg'))
  }
  // the album's order is nothing like the dates
  chosen = [7, 31, 2, 19, 38, 11, 0, 25, 14, 33, 5, 22, 29, 9, 36, 17].map((i) => ids[i])
  album = ((await (await send('POST', '/photos/albums', { name: 'Coast' })).json()) as { data: { id: string } }).data.id
  await send('POST', `/photos/albums/${album}/items`, { file_ids: chosen })
  await send('PUT', `/photos/albums/${album}/order`, { file_ids: chosen })
  await send('POST', '/photos/favorites', { file_ids: ids.filter((_, i) => i % 3 === 0) })
}, 180_000)
afterEach(async () => {
  for (const c of contexts.splice(0)) await c.close().catch(() => undefined)
})
afterAll(async () => {
  await browser?.close()
  server?.stop()
})

async function open(srv: Server, who: Account, phone: boolean, path: string): Promise<Page> {
  const context = await browser.newContext({ locale: 'en-US', viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 800 }, hasTouch: phone })
  context.setDefaultTimeout(15_000)
  contexts.push(context)
  expect((await context.request.post(`${srv.url}/api/v1/auth/login`, { data: { identifier: who.email, password: USER_PASSWORD } })).status()).toBe(200)
  const page = await context.newPage()
  await page.goto(srv.url + path)
  return page
}

const current = (page: Page) => page.locator('.lbs [aria-current="true"]')
const title = (page: Page) => page.locator('.lightbox .lb-top .n').innerText()

/** The open photo is the one marked, and its small picture lies wholly inside the strip. */
async function marked(page: Page, name: string) {
  await page.waitForFunction((n) => document.querySelector('.lbs [aria-current="true"]')?.getAttribute('aria-label')?.startsWith(n + ','), name)
  expect(await title(page)).toBe(name)
  expect(await current(page).count()).toBe(1)
  await page.waitForFunction(() => {
    const [item, strip] = ['.lbs [aria-current="true"]', '.lbs'].map((s) => document.querySelector(s)!.getBoundingClientRect())
    return item.left >= strip.left - 0.5 && item.right <= strip.right + 0.5
  })
}

/** The strip has `n` slots: what the view holds now. */
const sized = (page: Page, n: number) => page.waitForFunction((size) => Number(document.querySelector('.lbs [role="listitem"]')?.getAttribute('aria-setsize')) === size, n)

/** Every slot of the strip from its start to its end, by scrolling it: what a person sees going through it. */
async function contents(page: Page): Promise<string[]> {
  const found = new Map<number, string>()
  let total = -1
  const end = Date.now() + 15_000
  await page.locator('.lbs').evaluate((el) => (el.scrollLeft = 0))
  while (found.size !== total) {
    if (Date.now() > end) throw new Error(`strip: ${found.size} of ${total} slots seen`)
    await page.waitForTimeout(250)
    const now = await page.locator('.lbs [role="listitem"]').evaluateAll((els) => els.map((el) => [Number(el.getAttribute('aria-posinset')), Number(el.getAttribute('aria-setsize')), el.querySelector('button')!.getAttribute('aria-label')!.split(',')[0]] as const))
    for (const [at, size, name] of now) {
      total = size
      found.set(at, name)
    }
    await page.locator('.lbs').evaluate((el) => (el.scrollLeft = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1 ? 0 : el.scrollLeft + el.clientWidth))
  }
  return [...found].sort((a, b) => a[0] - b[0]).map(([, name]) => name)
}

async function openViewer(page: Page, name: string, phone: boolean) {
  const rows = await listPhotos(server.url, me)
  const tile = page.locator(`.ph[data-id="${rows.find((r) => r.name === name)!.id}"]`)
  await (phone ? tile.click() : tile.dblclick())
  await current(page).waitFor()
  await marked(page, name)
}

const VIEWS = {
  album: { path: () => `/photos/albums/${album}`, query: () => `album=${album}` },
  timeline: { path: () => '/photos', query: () => '' },
  favorites: { path: () => '/photos/library/favorites', query: () => 'favorite=true' },
} as const
type View = keyof typeof VIEWS
const expected = async (view: View) => (await listPhotos(server.url, me, VIEWS[view].query())).map((p) => p.name)

describe.each(['album', 'timeline', 'favorites'] as const)('R-124: the strip in the %s view', (view) => {
  test.each([false, true])('that view’s photos in its order; click, arrows, Trash, Hide and Undo (phone %p)', async (phone) => {
    const want = await expected(view)
    // the server gives the album in the order it was set: P07, P31, …
    if (view === 'album') expect(want).toEqual([7, 31, 2, 19, 38, 11, 0, 25, 14, 33, 5, 22, 29, 9, 36, 17].map((i) => `P${String(i).padStart(2, '0')}.jpg`))
    const page = await open(server, me, phone, VIEWS[view].path())
    const first = want[2]
    await openViewer(page, first, phone)
    expect(await contents(page)).toEqual(want)

    // back to the open photo, then a click on another one
    await openAgain(page, want, 2)
    await current(page).waitFor()
    await shot(page, `strip-${view}-${phone ? 'phone' : 'desktop'}`, 'r125')
    await page.locator(`.lbs button[aria-label^="${want[4]},"]`).click()
    await marked(page, want[4])
    await page.keyboard.press('ArrowRight')
    await marked(page, want[5])
    // the strip is one Tab stop, and the focus that was put in it stays with the open photo
    expect(await page.locator('.lbs button[tabindex="0"]').count()).toBe(1)
    await page.waitForFunction(() => document.activeElement === document.querySelector('.lbs [aria-current="true"]'))
    await page.keyboard.press('ArrowLeft')
    await marked(page, want[4])
    await page.keyboard.press('ArrowLeft')
    await marked(page, want[3])

    // Trash the open photo: it leaves the strip, the next one is open; Undo brings it back to its place
    const without = want.filter((n) => n !== want[3])
    await page.keyboard.press('Delete')
    await marked(page, want[4])
    await sized(page, without.length)
    expect(await contents(page)).toEqual(without)
    await page.locator('.toast').getByRole('button', { name: t('en', 'files.undo') }).click()
    await sized(page, want.length)
    expect(await contents(page)).toEqual(want)

    // Hide the open photo: a manual album keeps it, the other views drop it
    await openAgain(page, want, 4)
    const hidden = await title(page)
    await page.locator('.lightbox').getByRole('button', { name: t('en', 'photos.more') }).click()
    await page.getByRole('menuitem', { name: t('en', 'hid.hide') }).click()
    await page.locator('.toast').filter({ hasText: /hidden/ }).waitFor()
    const after = await expected(view)
    expect(after).toEqual(view === 'album' ? want : want.filter((n) => n !== hidden))
    await sized(page, after.length)
    expect(await contents(page)).toEqual(after)
    await page.locator('.toast').getByRole('button', { name: t('en', 'files.undo') }).click()
    await sized(page, want.length)
    expect(await contents(page)).toEqual(want)
    expect(await expected(view)).toEqual(want)
  }, 90_000)
})

/** Scrolls the strip to the slot and clicks it. */
async function openAgain(page: Page, names: string[], slot: number) {
  await page.locator('.lbs').evaluate((el, i) => {
    const track = el.querySelector<HTMLElement>('.lbs-track')!
    el.scrollLeft = track.offsetLeft + (i * track.offsetWidth) / Number(el.querySelector('[role="listitem"]')!.getAttribute('aria-setsize')) - el.clientWidth / 2
  }, slot)
  await page.locator(`.lbs button[aria-label^="${names[slot]},"]`).click()
  await marked(page, names[slot])
}

describe('R-124: a library of 5,000 photos', () => {
  const COUNT = 5000
  let big: Server
  let owner: Account

  beforeAll(async () => {
    big = await startServer()
    owner = await register(big.url, 'big-owner', USER_PASSWORD)
    await uploadLibrary(big.url, owner, await baseJpegs(browser), COUNT, [null])
  }, 900_000)
  afterAll(() => big?.stop())

  test.each([false, true])('opens quickly, keeps few slots, asks few pictures, stays smooth with the arrow held (phone %p)', async (phone) => {
    const page = await open(big, owner, phone, '/photos')
    const tile = page.locator('.ph[role="option"]').first()
    await page.locator('.ph img').first().waitFor()
    await page.waitForLoadState('networkidle')
    const asked: string[] = []
    let waiting = 0
    page.on('request', (r) => r.url().includes('/thumbnail?size=256') && (asked.push(r.url()), waiting++))
    for (const done of ['requestfinished', 'requestfailed'] as const) page.on(done, (r) => r.url().includes('/thumbnail?size=256') && waiting--)

    const began = Date.now()
    await (phone ? tile.click() : tile.dblclick())
    await page.waitForFunction(() => (document.querySelector('.lbs [aria-current="true"] img') as HTMLImageElement | null)?.complete)
    const openMs = Date.now() - began
    await page.waitForLoadState('networkidle')
    const slots = () => page.locator('.lbs-item').count()
    const [openSlots, openAsked] = [await slots(), asked.length]
    expect(await page.locator('.lbs [role="listitem"]').first().getAttribute('aria-setsize')).toBe(String(COUNT))

    // hold the right arrow: the key repeats about 30 times a second
    await page.evaluate(() => {
      const frames: number[] = []
      Object.assign(window, { frames })
      let last = performance.now()
      const tick = (now: number) => {
        frames.push(now - last)
        last = now
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    const heldFrom = await title(page)
    let mostSlots = 0
    for (let i = 0; i < 150; i++) {
      await page.keyboard.down('ArrowRight')
      await page.waitForTimeout(33)
      if (i % 15 === 0) mostSlots = Math.max(mostSlots, await slots())
    }
    await page.keyboard.up('ArrowRight')
    const frames = (await page.evaluate(() => (window as unknown as { frames: number[] }).frames)).sort((a, b) => a - b)
    const [median, p95, worst] = [frames[Math.floor(frames.length / 2)], frames[Math.floor(frames.length * 0.95)], frames.at(-1)!]
    const reached = await title(page)
    await marked(page, reached)
    const heldAsked = asked.length - openAsked

    // to the far end of the strip and open the oldest photo
    // The box makes a small picture when it is first asked for, and this test runs an unoptimized build: the ones
    // flown past are let through first, so that the jump is timed and not their backlog. Also ends the glide to the
    // last photo (a wheel or a finger would stop it).
    const held = Date.now()
    while (waiting > 0 && Date.now() - held < 90_000) await page.waitForTimeout(100)
    await page.waitForTimeout(600)
    await page.locator('.lbs').evaluate((el) => (el.scrollLeft = el.scrollWidth))
    const last = page.locator(`.lbs [role="listitem"][aria-posinset="${COUNT}"] button`)
    const jumpBegan = Date.now()
    await last.waitFor()
    await last.click()
    const oldest = (await last.getAttribute('aria-label'))!.split(',')[0]
    await marked(page, oldest)
    const jumpMs = Date.now() - jumpBegan
    await page.waitForLoadState('networkidle')
    mostSlots = Math.max(mostSlots, await slots())

    console.log(
      `R-124 5,000 photos, ${phone ? 'phone' : 'desktop'}: viewer open ${openMs} ms; slots in the DOM ${openSlots} at open, ${mostSlots} at most; small pictures asked ${openAsked} at open, ${heldAsked} while holding (${heldFrom} -> ${reached}), ${asked.length} in all; frames median ${median.toFixed(1)} ms, p95 ${p95.toFixed(1)} ms, worst ${worst.toFixed(1)} ms (${frames.length}); jump to the end ${jumpMs} ms`,
    )
    expect(reached).not.toBe(heldFrom)
    expect(openMs).toBeLessThan(3000)
    expect(Math.max(openSlots, mostSlots)).toBeLessThanOrEqual(75)
    expect(openAsked).toBeLessThanOrEqual(75)
    expect(asked.length).toBeLessThan(600)
    expect(p95).toBeLessThan(100)
    expect(worst).toBeLessThan(1000)
    expect(jumpMs).toBeLessThan(5000)
  }, 120_000)
})
