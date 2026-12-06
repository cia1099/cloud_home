// R-082 (PDF preview of signed-in files and shares) and R-088 (one media element at a time, none left behind after
// another file is opened), in real Chromium against the real server.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Browser, BrowserContext, Page } from 'playwright-core'
import { launch, startServer, USER_PASSWORD, type Server } from './harness'
import { shot } from './media'
import { makePdf } from './pdf'

let server: Server
let browser: Browser

beforeAll(async () => {
  server = await startServer()
  browser = await launch()
})
afterAll(async () => {
  await browser?.close()
  server?.stop()
})

async function signedIn(name: string): Promise<BrowserContext> {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } })
  ctx.setDefaultTimeout(15_000)
  const res = await ctx.request.post(server.url + '/api/v1/auth/register', { data: { username: name, password: USER_PASSWORD, email: `${name.toLowerCase()}@example.test` } })
  expect(res.ok()).toBe(true)
  return ctx
}

async function upload(ctx: BrowserContext, name: string, mimeType: string, buffer: Buffer): Promise<string> {
  const res = await ctx.request.post(server.url + '/api/v1/files/upload', { multipart: { name, file: { name, mimeType, buffer } } })
  expect(res.ok()).toBe(true)
  return ((await res.json()) as { data: { id: string } }).data.id
}

describe('PDF preview (R-082)', () => {
  // The standard pdf.js build needs Promise.try and Map.getOrInsertComputed; browsers from before late 2025 lack them.
  const oldBrowser = () => {
    // @ts-expect-error emulating a missing API
    delete Map.prototype.getOrInsertComputed
    // @ts-expect-error emulating a missing API
    delete Promise.try
  }

  for (const [label, emulateOld] of [['current browser', false], ['browser without Promise.try and Map.getOrInsertComputed', true]] as const) {
    test(`a signed-in file and a public share render their pages in a ${label}`, async () => {
      const ctx = await signedIn(emulateOld ? 'Olga' : 'Pat')
      if (emulateOld) await ctx.addInitScript(oldBrowser)
      const id = await upload(ctx, 'Report.pdf', 'application/pdf', makePdf(['First page', 'Second page', 'Third page']))
      const share = await ctx.request.post(server.url + '/api/v1/shares', { data: { file_id: id, can_download: true, expires_at: null, recipient_ids: [] } })
      const token = ((await share.json()) as { data: { token: string } }).data.token

      const page = await ctx.newPage()
      await page.goto(server.url + '/files')
      await page.getByText('Report.pdf').first().dblclick()
      const dialog = page.getByRole('dialog')
      await dialog.locator('.pdf-page canvas').first().waitFor()
      expect(await dialog.getByText('Page 1 of 3').count()).toBe(1)
      expect(await dialog.locator('.pv-state').count()).toBe(0)
      await shot(page, emulateOld ? 'r082-pdf-old-browser' : 'r082-pdf-desktop')

      const pub = await ctx.newPage()
      await pub.goto(server.url + '/s/' + token)
      await pub.locator('.pdf-page canvas').first().waitFor()
      expect(await pub.locator('.pv-state').count()).toBe(0)
      await shot(pub, emulateOld ? 'r082-pdf-share-old-browser' : 'r082-pdf-share')
      await ctx.close()
    })
  }
})

function clip(dir: string, name: string, color: string, tone: number): Buffer {
  const out = join(dir, name)
  const run = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `color=c=${color}:s=320x180:d=30:r=10`, '-f', 'lavfi', '-i', `sine=f=${tone}:d=30`, '-c:v', 'libvpx', '-b:v', '100k', '-c:a', 'libopus', '-shortest', out])
  if (run.status !== 0) throw new Error('ffmpeg failed: ' + run.stderr)
  return readFileSync(out)
}

describe('media playback (R-088)', () => {
  test('opening another video leaves exactly one playing and no Picture-in-Picture behind', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ch-r088-'))
    try {
      const ctx = await signedIn('Vera')
      await upload(ctx, 'A clip.webm', 'video/webm', clip(dir, 'a.webm', 'red', 440))
      await upload(ctx, 'B clip.webm', 'video/webm', clip(dir, 'b.webm', 'blue', 880))
      // Every media element the page ever plays, detached ones included: a ghost keeps its sound and its PiP window.
      await ctx.addInitScript(() => {
        const seen = new Set<HTMLMediaElement>()
        ;(window as unknown as { __seen: Set<HTMLMediaElement> }).__seen = seen
        const play = HTMLMediaElement.prototype.play
        HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
          seen.add(this)
          return play.call(this)
        }
      })
      const page: Page = await ctx.newPage()
      const state = () =>
        page.evaluate(() => {
          const seen = (window as unknown as { __seen: Set<HTMLMediaElement> }).__seen
          return {
            playing: [...seen].filter((v) => !v.paused && !v.ended).length,
            pip: document.pictureInPictureElement ? 'element' : '',
            attached: [...seen].filter((v) => v.isConnected).length,
          }
        })
      await page.goto(server.url + '/files')
      await page.getByText('A clip.webm').first().dblclick()
      const dialog = page.getByRole('dialog')
      await dialog.locator('video').waitFor()
      await dialog.locator('video').evaluate((v: HTMLVideoElement) => v.play())
      await page.waitForFunction(() => ((document.querySelector('dialog video') as HTMLVideoElement | null)?.currentTime ?? 0) > 0)
      expect((await state()).playing).toBe(1)
      // Chrome keeps a video that is in Picture-in-Picture playing after it leaves the page, so this is the case that matters.
      await page.keyboard.press('p')
      await page.waitForFunction(() => !!document.pictureInPictureElement)

      await page.keyboard.press('n') // the player's next-file shortcut
      await page.waitForFunction(() => document.querySelector('dialog')?.getAttribute('aria-label')?.includes('B clip') ?? false)
      await dialog.locator('video').evaluate((v: HTMLVideoElement) => v.play())
      await page.waitForTimeout(500)
      const after = await state()
      expect(after.playing).toBe(1)
      expect(after.pip).toBe('')
      expect(after.attached).toBe(1)

      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
      expect((await state()).playing).toBe(0)
      await ctx.close()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('Sign out in the sidebar (R-006)', () => {
  for (const [label, width] of [['desktop sidebar', 1600], ['tablet icon rail', 900]] as const) {
    test(`the ${label} has a Sign Out button that ends the session`, async () => {
      const ctx = await signedIn(`Sid${width}`)
      const page = await ctx.newPage()
      await page.setViewportSize({ width, height: 800 })
      await page.goto(server.url + '/files')
      const button = page.locator('nav.side').getByRole('button', { name: 'Sign Out' })
      await button.waitFor()
      await shot(page, `r006-signout-${width}`)
      await button.click()
      await page.getByRole('heading', { name: 'Sign In' }).waitFor()
      await ctx.close()
    })
  }
})
