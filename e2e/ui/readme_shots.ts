// Screenshots for the README (R-075), taken from the real web app served by the real binary:
//
//   scripts/readme_shots.sh        (writes docs/images/shot-{files,preview,upload,share,trash,update}-{light,dark}.webp)
//
// Not a test. It seeds one fictional family with generated pictures (no real data), then captures
// the six screens at 1440x900 CSS pixels (1600 px wide) in both colour schemes, English UI.
// The software-update page is shown "update available" by answering the admin update status
// request in the browser: a development box has no install folder, so it cannot offer an update.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Browser, BrowserContext, Page } from 'playwright-core'
import { ADMIN_PASSWORD, launch, REPO, startServer, USER_PASSWORD, type Server } from './harness'

const OUT = join(REPO, 'docs/images')
const MAX_BYTES = 300 * 1024
const VIEWPORT = { width: 1440, height: 900 }
const SCALE = 1600 / 1440

const PHOTOS = ['Rooftops', 'Tram 28', 'Beach day', 'Sunset', 'Market', 'Harbour', 'Old town', 'Lighthouse']
const PALETTES: [string, string, string][] = [
  ['#ffb36b', '#ff6f91', '#3b2f63'],
  ['#8fd3f4', '#84fab0', '#2a6f77'],
  ['#fddb92', '#d1fdff', '#3a7ca5'],
  ['#ff9a8b', '#ff6a88', '#4a2c5a'],
  ['#c2e59c', '#64b3f4', '#2b5876'],
  ['#a1c4fd', '#c2e9fb', '#355c7d'],
  ['#fbc2eb', '#a6c1ee', '#4b3f72'],
  ['#ffecd2', '#fcb69f', '#5b3a4a'],
]

/** Draws a soft landscape per picture in the browser and returns JPEG bytes. */
async function paint(page: Page): Promise<Buffer[]> {
  const urls = await page.evaluate(
    ([palettes]) =>
      palettes.map(([top, mid, ground], i) => {
        const c = document.createElement('canvas')
        c.width = 1200
        c.height = 800
        const g = c.getContext('2d')!
        const sky = g.createLinearGradient(0, 0, 0, 560)
        sky.addColorStop(0, top)
        sky.addColorStop(1, mid)
        g.fillStyle = sky
        g.fillRect(0, 0, 1200, 800)
        g.fillStyle = 'rgba(255,255,255,0.85)'
        g.beginPath()
        g.arc(250 + i * 90, 190 + (i % 3) * 40, 70, 0, Math.PI * 2)
        g.fill()
        for (let layer = 0; layer < 3; layer++) {
          g.fillStyle = ground
          g.globalAlpha = 0.35 + layer * 0.3
          g.beginPath()
          g.moveTo(0, 800)
          for (let x = 0; x <= 1200; x += 20) g.lineTo(x, 520 + layer * 70 + Math.sin(x / (140 - layer * 30) + i * 2 + layer) * (50 - layer * 8))
          g.lineTo(1200, 800)
          g.fill()
        }
        return c.toDataURL('image/jpeg', 0.82)
      }),
    [PALETTES] as const,
  )
  return urls.map((u) => Buffer.from(u.split(',')[1], 'base64'))
}

async function encodeWebp(page: Page, png: Buffer): Promise<Buffer> {
  for (const quality of [0.86, 0.8, 0.74, 0.68, 0.6, 0.5]) {
    const url = await page.evaluate(
      async ([b64, q]) => {
        const img = new Image()
        img.src = 'data:image/png;base64,' + b64
        await img.decode()
        const c = document.createElement('canvas')
        c.width = img.naturalWidth
        c.height = img.naturalHeight
        c.getContext('2d')!.drawImage(img, 0, 0)
        return c.toDataURL('image/webp', q as number)
      },
      [png.toString('base64'), quality] as const,
    )
    const bytes = Buffer.from(url.split(',')[1], 'base64')
    if (bytes.length <= MAX_BYTES) return bytes
  }
  throw new Error('a screenshot does not fit in 300 KB even at low quality')
}

async function register(server: Server, name: string, ctx: BrowserContext): Promise<void> {
  const res = await ctx.request.post(server.url + '/api/v1/auth/register', {
    data: { username: name, password: USER_PASSWORD, email: `${name.toLowerCase().replace(/\s/g, '')}@example.test` },
  })
  if (!res.ok()) throw new Error('register failed: ' + (await res.text()))
}

async function run(browser: Browser, scheme: 'light' | 'dark', media: Buffer[]): Promise<void> {
  const server = await startServer()
  try {
    const ctx = await browser.newContext({ locale: 'en-US', colorScheme: scheme, viewport: VIEWPORT, deviceScaleFactor: SCALE, acceptDownloads: true })
    ctx.setDefaultTimeout(15_000)
    // the family: the two relatives exist so the share dialog has people to pick
    for (const name of ['Dad', 'Grandma']) await register(server, name, await browser.newContext())
    await register(server, 'Mei Lin', ctx)
    const api = ctx.request
    const post = async (path: string, data: object) => ((await (await api.post(server.url + '/api/v1' + path, { data })).json()) as { data: { id: string } }).data.id
    const upload = async (name: string, buffer: Buffer, mimeType: string, parent: string | null) => {
      const res = await api.post(server.url + '/api/v1/files/upload', { multipart: { ...(parent ? { parent_id: parent } : {}), name, file: { name, mimeType, buffer } } })
      if (!res.ok()) throw new Error('upload failed: ' + (await res.text()))
      return ((await res.json()) as { data: { id: string } }).data.id
    }

    const docs = await post('/folders', { name: 'Documents', parent_id: null })
    const trip = await post('/folders', { name: 'Summer in Lisbon', parent_id: null })
    await post('/folders', { name: 'School', parent_id: null })
    const note = (text: string) => Buffer.from(text.repeat(400))
    await upload('Insurance 2026.pdf', note('insurance '), 'application/pdf', docs)
    await upload('Recipes.txt', note('soup '), 'text/plain', docs)
    await upload('Old bills.pdf', note('bills '), 'application/pdf', docs)
    await upload('Draft notes.txt', note('draft '), 'text/plain', docs)
    const ids: string[] = []
    for (const [i, name] of PHOTOS.entries()) ids.push(await upload(`${name}.jpg`, media[i], 'image/jpeg', trip))
    await upload('Rooftops.jpg', media[0], 'image/jpeg', null)
    await upload('Sunset.jpg', media[3], 'image/jpeg', null)
    await upload('Harbour.jpg', media[5], 'image/jpeg', null)
    await upload('Lighthouse.jpg', media[7], 'image/jpeg', null)

    const page = await ctx.newPage()
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(server.url + '/files') // registering signed Mei Lin in on this context
    await page.getByRole('option', { name: /Documents/ }).waitFor()

    const take = async (stem: string) => {
      await page.mouse.move(VIEWPORT.width / 2, VIEWPORT.height - 4) // park the pointer away from hover states
      await page.getByText('moved to Trash').waitFor({ state: 'hidden', timeout: 15_000 }).catch(() => undefined)
      await page.waitForTimeout(900)
      const png = await page.screenshot()
      const bytes = await encodeWebp(page, png)
      writeFileSync(join(OUT, `shot-${stem}-${scheme}.webp`), bytes)
      console.log(`shot-${stem}-${scheme}.webp ${(bytes.length / 1024).toFixed(0)} KB`)
    }

    // 1. files (hero): root, grid, one picture selected
    await page.getByRole('option', { name: /Rooftops/ }).first().waitFor()
    await page.waitForTimeout(800)
    await page.getByRole('option', { name: /Harbour/ }).click()
    await take('files')

    // 2. preview: third picture of the trip folder, strip visible
    await page.getByRole('option', { name: /Summer in Lisbon/ }).dblclick()
    await page.getByRole('option', { name: /Beach day/ }).waitFor()
    await page.waitForTimeout(800)
    await page.getByRole('option', { name: /Beach day/ }).dblclick()
    const dialog = page.getByRole('dialog', { name: /Beach day/ })
    await dialog.locator('img').first().waitFor()
    await take('preview')
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })

    // 3. upload: two files at different progress on a slow link, with the drop highlight over the page
    const cdp = await ctx.newCDPSession(page)
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: 350 * 1024 })
    await page.getByRole('button', { name: 'Deselect' }).click()
    await page.getByRole('button', { name: 'Upload', exact: true }).click()
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('menuitem', { name: 'Upload Files', exact: true }).click()
    const filler = (n: number) => Buffer.alloc(n * 1024, 'cloud home ')
    await (await chooser).setFiles([
      { name: 'Kyoto trip.mp4', mimeType: 'video/mp4', buffer: filler(2200) },
      { name: 'Birthday.mov', mimeType: 'video/quicktime', buffer: filler(3400) },
      { name: 'Scan 0042.pdf', mimeType: 'application/pdf', buffer: filler(1500) },
    ])
    await page.getByRole('progressbar').first().waitFor()
    await page.waitForTimeout(3500)
    await page.evaluate(() => {
      const dt = new DataTransfer()
      dt.items.add(new File(['x'], 'drag.txt'))
      document.querySelector('.fpage')!.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt }))
    })
    await take('upload')
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
    await page.evaluate(() => window.dispatchEvent(new DragEvent('dragend')))
    await page.locator('.up-h b', { hasText: 'Upload complete' }).waitFor({ timeout: 30_000 }).catch(() => undefined)
    await page.getByRole('button', { name: 'Close' }).first().click().catch(() => undefined)

    // 4. share: specific people
    await page.goto(server.url + '/files')
    await page.getByRole('option', { name: /Sunset/ }).first().waitFor()
    await page.getByRole('option', { name: /Sunset/ }).first().click()
    await page.getByRole('button', { name: 'Actions for Sunset.jpg' }).click()
    await page.getByRole('menuitem', { name: 'Share' }).click()
    const share = page.getByRole('dialog')
    await share.getByRole('radio', { name: 'Specific people' }).click()
    await share.getByLabel('Grandma').check()
    await share.getByLabel('Dad').check()
    await take('share')
    await share.getByRole('button', { name: 'Cancel' }).click()

    // 5. trash: delete files and look at the list
    await page.getByRole('option', { name: /Documents/ }).dblclick()
    for (const n of ['Old bills.pdf', 'Draft notes.txt']) {
      await page.getByRole('option', { name: new RegExp(n.replace('.', '\\.')) }).click()
      await page.getByRole('button', { name: `Actions for ${n}` }).click()
      await page.getByRole('menuitem', { name: 'Move to Trash' }).click()
      await page.getByRole('option', { name: new RegExp(n.replace('.', '\\.')) }).waitFor({ state: 'hidden' })
    }
    await page.goto(server.url + '/files')
    await page.getByRole('option', { name: /Harbour/ }).first().click()
    await page.getByRole('button', { name: 'Actions for Harbour.jpg' }).click()
    await page.getByRole('menuitem', { name: 'Move to Trash' }).click()
    await page.getByRole('link', { name: 'Trash' }).first().click()
    await page.getByText('Old bills.pdf').waitFor()
    await take('trash')

    // 6. software update: "update available" answered in the browser (see the header comment)
    await page.route('**/api/v1/admin/update', async (route) => {
      if (route.request().method() !== 'GET') return route.continue()
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            enabled: true,
            phase: 'idle',
            current_version: '0.3.1',
            available: { version: '0.4.0', notes_url: 'https://github.com/cia1099/cloud_home/releases', size: 18_400_000 },
            last_checked_at: new Date().toISOString(),
            last_error: null,
            settings: { mode: 'manual', window: '02:00-03:00', channel: 'stable', check_interval_hours: 6 },
          },
        }),
      })
    })
    await page.getByRole('link', { name: 'Administration' }).click()
    await page.getByLabel('Administrator password').fill(ADMIN_PASSWORD)
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.getByRole('button', { name: /Install/ }).first().waitFor()
    await take('update')

    if (errors.length) console.warn('page errors:', errors)
    await ctx.close()
  } finally {
    server.stop()
  }
}

mkdirSync(OUT, { recursive: true })
const browser = await launch()
try {
  const scenery = await paint(await (await browser.newContext()).newPage())
  for (const scheme of ['light', 'dark'] as const) await run(browser, scheme, scenery)
} finally {
  await browser.close()
}
