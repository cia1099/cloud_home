// R-087: the preview is a layer over the folder; a click on the dimmed backdrop closes it, nothing inside it does.
// Real Chromium against the real server, at desktop and tablet width.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Browser, BrowserContext, Page } from 'playwright-core'
import { launch, startServer, USER_PASSWORD, type Server } from './harness'
import { clip, shot } from './media'
import { makePdf } from './pdf'
import { gradientPng } from './png'

let server: Server
let browser: Browser
let dir: string

beforeAll(async () => {
  server = await startServer()
  browser = await launch()
  dir = mkdtempSync(join(tmpdir(), 'ch-r087-'))
})
afterAll(async () => {
  await browser?.close()
  server?.stop()
  rmSync(dir, { recursive: true, force: true })
})

const SIZES = [
  ['desktop', { width: 1440, height: 900 }],
  ['tablet', { width: 900, height: 800 }],
] as const

async function signedIn(name: string, size: { width: number; height: number }): Promise<BrowserContext> {
  const ctx = await browser.newContext({ viewport: size })
  ctx.setDefaultTimeout(15_000)
  const res = await ctx.request.post(server.url + '/api/v1/auth/register', { data: { username: name, password: USER_PASSWORD, email: `${name.toLowerCase()}@example.test` } })
  expect(res.ok()).toBe(true)
  return ctx
}

async function upload(ctx: BrowserContext, name: string, mimeType: string, buffer: Buffer): Promise<void> {
  const res = await ctx.request.post(server.url + '/api/v1/files/upload', { multipart: { name, file: { name, mimeType, buffer } } })
  expect(res.ok()).toBe(true)
}

/** A point on the dimmed backdrop, inside the margin around the layer. */
const BACKDROP = { x: 10, y: 10 }
const layer = (page: Page) => page.locator('dialog.pv')
const openFile = async (page: Page, name: string) => {
  await page.goto(server.url + '/files')
  await page.getByText(name).first().dblclick()
  await layer(page).waitFor()
}
const stillOpen = async (page: Page) => {
  await page.waitForTimeout(300)
  expect(await layer(page).count()).toBe(1)
}

for (const [label, size] of SIZES) {
  describe(`preview layer, ${label} width (R-087)`, () => {
    test('a backdrop click closes an image; the picture, the top bar and the thumbnails never do', async () => {
      const ctx = await signedIn(`Img${label}`, size)
      for (const n of ['One', 'Two', 'Three']) await upload(ctx, `${n}.png`, 'image/png', gradientPng(640, 400))
      const page = await ctx.newPage()
      await page.goto(server.url + '/files')
      await page.getByText('Two.png').first().dblclick()
      await layer(page).waitFor()
      await shot(page, `r087-image-${label}`)

      // the layer has a visible margin and a dimmed, blurred backdrop
      const box = (await page.locator('.pv-layer').boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(28)
      expect(box.y).toBeGreaterThanOrEqual(28)
      expect(box.x + box.width).toBeLessThanOrEqual(size.width - 28)
      expect(await layer(page).evaluate((el) => getComputedStyle(el).backdropFilter)).toContain('blur')

      await page.locator('.pv-img img').click()
      await page.locator('.pv-top .t').click()
      await page.locator('.pv-strip button').nth(2).click()
      await stillOpen(page)

      await page.mouse.click(BACKDROP.x, BACKDROP.y)
      await layer(page).waitFor({ state: 'detached' })
      // the folder is back
      expect(await page.getByText('Two.png').count()).toBeGreaterThan(0)
      await ctx.close()
    })

    test('a drag that starts on the picture and ends on the backdrop does not close; one that starts on the backdrop does not either', async () => {
      const ctx = await signedIn(`Drag${label}`, size)
      await upload(ctx, 'Pic.png', 'image/png', gradientPng(640, 400))
      const page = await ctx.newPage()
      await openFile(page, 'Pic.png')
      const img = (await page.locator('.pv-img img').boundingBox())!
      await page.mouse.move(img.x + img.width / 2, img.y + img.height / 2)
      await page.mouse.down()
      await page.mouse.move(BACKDROP.x, BACKDROP.y, { steps: 8 })
      await page.mouse.up()
      await stillOpen(page)

      await page.mouse.move(BACKDROP.x, BACKDROP.y)
      await page.mouse.down()
      await page.mouse.move(img.x + img.width / 2, img.y + img.height / 2, { steps: 8 })
      await page.mouse.up()
      await stillOpen(page)

      await page.keyboard.press('Escape')
      await layer(page).waitFor({ state: 'detached' })
      await ctx.close()
    })

    test('a backdrop click closes a video and stops it; clicks on the picture and the controls do not close it', async () => {
      const ctx = await signedIn(`Vid${label}`, size)
      await upload(ctx, 'Clip.webm', 'video/webm', clip(dir, `${label}.webm`, 'teal', 440))
      await ctx.addInitScript(() => {
        const seen = new Set<HTMLMediaElement>()
        ;(window as unknown as { __seen: Set<HTMLMediaElement> }).__seen = seen
        const play = HTMLMediaElement.prototype.play
        HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
          seen.add(this)
          return play.call(this)
        }
      })
      const page = await ctx.newPage()
      await openFile(page, 'Clip.webm')
      const video = layer(page).locator('video')
      await video.waitFor()
      await video.evaluate((v: HTMLVideoElement) => v.play())
      await page.waitForFunction(() => (document.querySelector('dialog video') as HTMLVideoElement).currentTime > 0)
      await shot(page, `r087-video-${label}`)

      const playing = () => page.evaluate(() => [...(window as unknown as { __seen: Set<HTMLMediaElement> }).__seen].filter((v) => !v.paused).length)
      await layer(page).locator('.pl-surface').click() // the picture toggles play and pause, it does not close
      await stillOpen(page)
      await layer(page).getByRole('button', { name: /^(Play|Pause)/ }).first().click()
      await layer(page).locator('[role=slider]').first().click()
      await stillOpen(page)
      await video.evaluate((v: HTMLVideoElement) => v.play())
      expect(await playing()).toBe(1)

      await page.mouse.click(BACKDROP.x, BACKDROP.y)
      await layer(page).waitFor({ state: 'detached' })
      expect(await playing()).toBe(0)
      await ctx.close()
    })

    test('a backdrop click closes a PDF', async () => {
      const ctx = await signedIn(`Pdf${label}`, size)
      await upload(ctx, 'Doc.pdf', 'application/pdf', makePdf(['First', 'Second']))
      const page = await ctx.newPage()
      await openFile(page, 'Doc.pdf')
      await layer(page).locator('.pdf-page canvas').first().waitFor()
      await layer(page).locator('.pdf-page canvas').first().click()
      await stillOpen(page)
      await shot(page, `r087-pdf-${label}`)
      await page.mouse.click(BACKDROP.x, BACKDROP.y)
      await layer(page).waitFor({ state: 'detached' })
      await ctx.close()
    })

    test('a backdrop click closes clean Markdown; with unsaved edits it asks first and keeps every edit', async () => {
      const ctx = await signedIn(`Md${label}`, size)
      await upload(ctx, 'Notes.md', 'text/markdown', Buffer.from('# Title\n\nHello\n'))
      const page = await ctx.newPage()
      await openFile(page, 'Notes.md')
      await layer(page).getByRole('heading', { name: 'Title' }).waitFor()
      await page.mouse.click(BACKDROP.x, BACKDROP.y)
      await layer(page).waitFor({ state: 'detached' })

      await openFile(page, 'Notes.md')
      await layer(page).getByRole('button', { name: 'Edit', exact: true }).click()
      const editor = layer(page).locator('textarea')
      await editor.fill('# Title\n\nHello\n\nMy unsaved sentence\n')
      await layer(page).getByText('Unsaved changes').waitFor()
      await page.waitForTimeout(300) // the preview learns about the edit one render after the status text
      await page.mouse.click(BACKDROP.x, BACKDROP.y)
      const alert = page.getByRole('alertdialog')
      await alert.waitFor()
      await shot(page, `r087-markdown-unsaved-${label}`)
      expect(await layer(page).count()).toBe(1)

      await alert.getByRole('button', { name: 'Cancel' }).click() // keep editing
      await stillOpen(page)
      expect(await editor.inputValue()).toContain('My unsaved sentence')

      await layer(page).getByRole('button', { name: 'Close' }).first().click() // the close button asks too
      await alert.waitFor()
      await alert.getByRole('button', { name: 'Discard' }).click()
      await layer(page).waitFor({ state: 'detached' })
      await ctx.close()
    })
  })
}

describe('Photos lightbox layer (R-087)', () => {
  test('a backdrop click closes the lightbox, a click on the photo does not', async () => {
    const ctx = await signedIn('Lightbox', SIZES[0][1])
    for (const n of ['a', 'b', 'c']) await upload(ctx, `${n}.png`, 'image/png', gradientPng(640, 400))
    const page = await ctx.newPage()
    await page.goto(server.url + '/photos')
    await page.locator('.ph[role="option"]').first().dblclick() // a click selects, a double-click opens (R-105)
    const lb = page.locator('.lightbox')
    await lb.waitFor()
    await shot(page, 'r087-lightbox-desktop')
    await page.locator('.lb-box').first().click()
    await page.waitForTimeout(300)
    expect(await lb.count()).toBe(1)
    await page.mouse.click(BACKDROP.x, BACKDROP.y)
    await lb.waitFor({ state: 'detached' })
    await ctx.close()
  })
})
