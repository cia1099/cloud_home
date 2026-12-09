// R-088: a video in Picture-in-Picture is parked invisibly, so the folder behind stays usable and the video keeps playing.
// Real Chromium against the real server. Real PiP is tried first; when headless Chromium has no PiP the browser's PiP state is
// simulated (document.pictureInPictureElement plus the enterpictureinpicture event) and the app's own park code runs.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Browser, Page } from 'playwright-core'
import { launch, startServer, USER_PASSWORD, type Server } from './harness'
import { clip, shot } from './media'

let server: Server
let browser: Browser
let dir: string

beforeAll(async () => {
  server = await startServer()
  browser = await launch()
  dir = mkdtempSync(join(tmpdir(), 'ch-r088-'))
})
afterAll(async () => {
  await browser?.close()
  server?.stop()
  rmSync(dir, { recursive: true, force: true })
})

/** Enters Picture-in-Picture for real when the browser can, otherwise simulates the browser state. Returns which. */
async function enterPip(page: Page): Promise<'real' | 'simulated'> {
  if (await page.evaluate(() => document.pictureInPictureEnabled)) {
    await page.getByRole('button', { name: /picture/i }).first().click().catch(() => undefined)
    const ok = await page.waitForFunction(() => !!document.pictureInPictureElement, null, { timeout: 3000 }).then(() => true, () => false)
    if (ok) return 'real'
  }
  await page.evaluate(() => {
    const video = document.querySelector('dialog video') as HTMLVideoElement
    Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, get: () => video })
    video.dispatchEvent(new Event('enterpictureinpicture'))
  })
  return 'simulated'
}

describe('Picture-in-Picture parking (R-088)', () => {
  test('the parked video does not cover the folder; a tile is clickable while it plays', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    ctx.setDefaultTimeout(15_000)
    const reg = await ctx.request.post(server.url + '/api/v1/auth/register', { data: { username: 'Alice', password: USER_PASSWORD, email: 'alice@example.test' } })
    expect(reg.ok()).toBe(true)
    expect((await ctx.request.post(server.url + '/api/v1/folders', { data: { name: 'Holidays', parent_id: null } })).ok()).toBe(true)
    const name = 'Clip.webm'
    const buffer = clip(dir, 'a.webm', 'teal', 440)
    expect((await ctx.request.post(server.url + '/api/v1/files/upload', { multipart: { name, file: { name, mimeType: 'video/webm', buffer } } })).ok()).toBe(true)
    const page = await ctx.newPage()
    await page.goto(server.url + '/files')
    await page.getByText('Clip.webm').first().dblclick()
    const video = page.locator('dialog video')
    await video.waitFor()
    await video.evaluate((v: HTMLVideoElement) => v.play())
    await page.waitForFunction(() => (document.querySelector('dialog video') as HTMLVideoElement).currentTime > 0)

    console.log('PiP mode:', await enterPip(page))
    await page.locator('dialog.pv').waitFor({ state: 'detached' })

    // the parked element is still in the page, tiny, invisible and inert, with no player class
    const parked = await page.evaluate(() => {
      const v = document.body.querySelector(':scope > video') as HTMLVideoElement
      const cs = getComputedStyle(v)
      return { className: v.className, ariaHidden: v.getAttribute('aria-hidden'), w: v.getBoundingClientRect().width, opacity: cs.opacity, pe: cs.pointerEvents, display: cs.display, paused: v.paused }
    })
    expect(parked).toEqual({ className: '', ariaHidden: 'true', w: 1, opacity: '0', pe: 'none', display: 'block', paused: false })

    // the viewport centre belongs to the folder view, not the video
    const hit = await page.evaluate(() => {
      const el = document.elementFromPoint(innerWidth / 2, innerHeight / 2)
      return { isVideo: el instanceof HTMLVideoElement, inFolder: !!el?.closest('.scroller, .state, main') }
    })
    expect(hit).toEqual({ isVideo: false, inFolder: true })
    await shot(page, 'R-088-pip-parked', 'R-088')

    // a folder tile opens while the video keeps playing
    await page.locator('.tile, .lrow').filter({ has: page.getByText('Holidays', { exact: true }) }).first().dblclick()
    await page.waitForURL(/\/files\/.+/)
    expect(await page.evaluate(() => (document.body.querySelector(':scope > video') as HTMLVideoElement).paused)).toBe(false)
    await ctx.close()
  })
})
