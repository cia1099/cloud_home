// Screenshots and a short recording of R-123 for the report, from the real app with invented names and drawn pictures.
// Run from e2e/ui after building the binary and ui/dist: `bun r123_shots.ts` (writes reports/media/R-123/).
import { spawnSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { connect, type Socket } from 'node:net'
import { join } from 'node:path'
import type { Browser, BrowserContext, BrowserContextOptions, Locator, Page } from 'playwright-core'
import { launch, REPO, startServer, USER_PASSWORD } from './harness'
import { makePdf } from './pdf'
import { api, folder, register, upload, type Account } from './photos_data'

const OUT = join(REPO, 'reports/media/R-123')
mkdirSync(OUT, { recursive: true })

const server = await startServer()
process.on('exit', () => server.stop()) // also when a step fails
const url = server.url
const browser: Browser = await launch()

/** A drawn landscape: sky, sun, two ridges and water. */
async function landscape(width: number, height: number, hue: number): Promise<Buffer> {
  const page = await browser.newPage()
  const data: string = await page.evaluate(
    ({ width, height, hue }) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const c = canvas.getContext('2d')!
      const sky = c.createLinearGradient(0, 0, 0, height * 0.7)
      sky.addColorStop(0, `hsl(${hue} 55% 45%)`)
      sky.addColorStop(1, `hsl(${hue - 180} 80% 76%)`)
      c.fillStyle = sky
      c.fillRect(0, 0, width, height)
      c.fillStyle = 'hsl(44 100% 80%)'
      c.beginPath()
      c.arc(width * 0.68, height * 0.34, width * 0.09, 0, Math.PI * 2)
      c.fill()
      for (const [base, tall, light] of [[0.62, 0.22, 34], [0.7, 0.14, 22]]) {
        c.fillStyle = `hsl(${hue} 35% ${light}%)`
        c.beginPath()
        c.moveTo(0, height)
        for (let x = 0; x <= width; x += width / 8) c.lineTo(x, height * (base - tall * Math.abs(Math.sin((x / width) * 5 + light))))
        c.lineTo(width, height)
        c.fill()
      }
      c.fillStyle = `hsl(${hue} 45% 30%)`
      c.fillRect(0, height * 0.74, width, height * 0.26)
      c.strokeStyle = 'rgba(255,230,190,.5)'
      c.lineWidth = height / 200
      for (let i = 0; i < 9; i++) {
        c.beginPath()
        c.moveTo(width * (0.6 + 0.008 * i), height * (0.77 + 0.025 * i))
        c.lineTo(width * (0.76 - 0.008 * i), height * (0.77 + 0.025 * i))
        c.stroke()
      }
      return canvas.toDataURL('image/jpeg', 0.85).split(',')[1]
    },
    { width, height, hue },
  )
  await page.close()
  return Buffer.from(data, 'base64')
}

await register(url, 'keeper', USER_PASSWORD) // the first account is the administrator: not one that is pictured
const maya = await register(url, 'Maya', USER_PASSWORD)
const ben = await register(url, 'Ben', USER_PASSWORD)
const benId = ((await (await api(url, '/auth/me', { token: ben.token })).json()) as { data: { id: string } }).data.id

const put = (who: Account, name: string, bytes: Buffer, parent: string, type = 'application/octet-stream') => upload(url, who, name, bytes, type, parent)
async function share(fileId: string, to: string[] = []): Promise<{ id: string; token: string }> {
  const r = await api(url, '/shares', { method: 'POST', token: maya.token, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ file_id: fileId, expires_at: null, recipient_ids: to }) })
  return ((await r.json()) as { data: { id: string; token: string } }).data
}

const trip = await folder(url, maya, 'Lakeside Weekend')
const saturday = await folder(url, maya, 'Saturday', trip)
await folder(url, maya, 'Receipts', trip)
await put(maya, 'sunrise.jpg', await landscape(1200, 900, 214), trip, 'image/jpeg')
await put(maya, 'pine trail.jpg', await landscape(1200, 900, 150), trip, 'image/jpeg')
await put(maya, 'evening pier.jpg', await landscape(900, 1200, 262), trip, 'image/jpeg')
await put(maya, 'menu.pdf', makePdf(['Saturday supper']), trip, 'application/pdf')
await put(maya, 'packing list.md', Buffer.from('# Packing list\n\n- Tent\n- Stove\n- Rain jackets\n'), trip, 'text/markdown')
await put(maya, '行李清单.txt', Buffer.from('帐篷、炉子、雨衣\n'), trip, 'text/plain')
await put(maya, 'morning swim.jpg', await landscape(1200, 900, 190), saturday, 'image/jpeg')
await put(maya, 'lunch by the water.jpg', await landscape(1200, 900, 36), saturday, 'image/jpeg')
await put(maya, 'campfire notes.txt', Buffer.from('Bring more wood.\n'), saturday, 'text/plain')

const zhTrip = await folder(url, maya, '湖边周末')
await folder(url, maya, '星期六', zhTrip)
await put(maya, '日出.jpg', await landscape(1200, 900, 214), zhTrip, 'image/jpeg')
await put(maya, '松林小路.jpg', await landscape(1200, 900, 150), zhTrip, 'image/jpeg')
await put(maya, '晚餐菜单.pdf', makePdf(['Menu']), zhTrip, 'application/pdf')
await put(maya, '行李清单.txt', Buffer.from('帐篷、炉子、雨衣\n'), zhTrip, 'text/plain')

const link = await share(trip)
const zhLink = await share(zhTrip)
const garden = await folder(url, maya, 'Garden plans')
await put(maya, 'beds.txt', Buffer.from('tomatoes'), garden, 'text/plain')
await share(await upload(url, maya, 'train tickets.pdf', makePdf(['Tickets']), 'application/pdf'), [benId])
await share(garden, [benId])
const received = await share(trip, [benId])

const PHONE: BrowserContextOptions = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }
const DESKTOP: BrowserContextOptions = { viewport: { width: 1200, height: 760 } }

async function open(options: BrowserContextOptions, who?: Account): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ locale: 'en-US', colorScheme: 'light', ...options })
  context.setDefaultTimeout(12_000)
  if (who) await context.request.post(`${url}/api/v1/auth/login`, { data: { identifier: who.email, password: USER_PASSWORD } })
  return { context, page: await context.newPage() }
}

const row = (page: Page, name: string) => page.locator(`.sf-name[title="${name}"]`)
async function shot(page: Page, name: string) {
  await page.waitForTimeout(900) // transitions and pictures
  await page.screenshot({ path: join(OUT, `${name}.jpg`), type: 'jpeg', quality: 82 })
}

async function visit(name: string, path: string, first: string, options: BrowserContextOptions, who?: Account, then?: (page: Page) => Promise<unknown>) {
  const { context, page } = await open(options, who)
  await page.goto(url + path)
  await row(page, first).waitFor()
  await then?.(page)
  await shot(page, name)
  await context.close()
}

await visit('link-desktop-light-en', `/s/${link.token}`, 'sunrise.jpg', DESKTOP)
await visit('link-phone-dark-en', `/s/${link.token}`, 'sunrise.jpg', { ...PHONE, colorScheme: 'dark' })
await visit('link-phone-light-zh-Hans', `/s/${zhLink.token}`, '日出.jpg', { ...PHONE, locale: 'zh-CN' })
await visit('link-subfolder-phone', `/s/${link.token}/${saturday}`, 'morning swim.jpg', PHONE)
await visit('link-preview-phone', `/s/${link.token}`, 'sunrise.jpg', PHONE, undefined, async (page) => {
  await row(page, 'sunrise.jpg').click()
  await page.waitForFunction(() => (document.querySelector('dialog.pv img') as HTMLImageElement | null)?.naturalWidth === 1200)
})
await visit('received-folder-desktop', `/shared/with/${received.id}`, 'sunrise.jpg', DESKTOP, ben)
await visit('received-folder-phone', `/shared/with/${received.id}`, 'sunrise.jpg', PHONE, ben)
await visit('empty-folder-phone', `/s/${link.token}`, 'Receipts', PHONE, undefined, async (page) => {
  await row(page, 'Receipts').click()
  await page.getByText('Nothing here yet').waitFor()
})

for (const [name, options] of [['shared-with-you-desktop', DESKTOP], ['shared-with-you-phone', PHONE]] as const) {
  const { context, page } = await open(options, ben)
  await page.goto(`${url}/shared?tab=with`)
  await page.getByText('train tickets.pdf').waitFor()
  await shot(page, name)
  await context.close()
}

{
  const { context, page } = await open(DESKTOP, maya)
  await page.goto(`${url}/files`)
  await page.getByRole('button', { name: 'Actions for Lakeside Weekend' }).click()
  await page.getByRole('menuitem', { name: 'Share' }).click()
  await page.getByText('Files you add to this folder later').waitFor()
  await shot(page, 'share-dialog-folder-note')
  await context.close()
}

/* the busy notice: two other visitors hold the two archive places (a large file, and they stop reading) */
await put(maya, 'holiday video.mp4', Buffer.alloc(32 * 1024 * 1024, 1), trip, 'video/mp4')
{
  const { context, page } = await open(PHONE)
  await page.goto(`${url}/s/${link.token}`)
  await row(page, 'sunrise.jpg').waitFor()
  const { hostname, port } = new URL(url)
  const hold = () =>
    new Promise<Socket>((done) => {
      const socket = connect(Number(port), hostname, () => socket.write(`GET /api/v1/public/shares/${link.token}/download HTTP/1.1\r\nHost: x\r\n\r\n`))
      socket.once('data', () => {
        socket.pause()
        done(socket)
      })
    })
  const held = [await hold(), await hold()]
  await page.locator('.sf-hero button').click()
  await page.getByRole('alert').waitFor()
  await shot(page, 'link-busy-phone')
  for (const socket of held) socket.destroy()
  await context.close()
}

/* the recording: open the link, enter a folder, preview, go back, Download All */
{
  const size = { width: 960, height: 640 }
  const raw = join(server.dir, 'video')
  const { context, page } = await open({ viewport: size, recordVideo: { dir: raw, size }, acceptDownloads: true })
  await context.addInitScript(() => {
    addEventListener('DOMContentLoaded', () => {
      const dot = document.createElement('div')
      dot.style.cssText = 'position:fixed;z-index:2147483647;width:18px;height:18px;margin:-9px;border-radius:50%;background:rgba(0,0,0,.35);border:2px solid #fff;pointer-events:none;left:-40px;top:0;transition:left .5s,top .5s'
      document.documentElement.append(dot)
      addEventListener('mousemove', (e) => {
        dot.style.left = `${e.clientX}px`
        dot.style.top = `${e.clientY}px`
        // a dialog is above the page: the pointer moves into it
        ;(document.querySelector('dialog[open]') ?? document.documentElement).append(dot)
      })
    })
  })
  const point = async (target: Locator) => {
    const box = (await target.boundingBox())!
    await page.mouse.move(box.x + Math.min(box.width / 2, 60), box.y + box.height / 2)
    await page.waitForTimeout(800)
    await target.click()
  }
  await page.goto(`${url}/s/${link.token}`)
  await row(page, 'Saturday').waitFor()
  await page.waitForTimeout(1500)
  await point(row(page, 'Saturday'))
  await row(page, 'morning swim.jpg').waitFor()
  await page.waitForTimeout(1200)
  await point(row(page, 'morning swim.jpg'))
  await page.locator('dialog.pv img').first().waitFor()
  await page.waitForTimeout(1800)
  await point(page.getByRole('button', { name: 'Close', exact: true }))
  await page.waitForTimeout(600)
  await point(page.getByRole('link', { name: 'Lakeside Weekend', exact: true }))
  await row(page, 'sunrise.jpg').waitFor()
  await page.waitForTimeout(1000)
  await point(page.locator('.sf-hero button'))
  await page.getByText('Your ZIP download has started.').waitFor()
  await page.waitForTimeout(2000)
  const video = page.video()!
  await context.close()
  const ran = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', await video.path(), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '28', '-preset', 'slow', '-movflags', '+faststart', '-an', join(OUT, 'folder-link.mp4')])
  if (ran.status !== 0) throw new Error(`ffmpeg: ${ran.stderr}`)
  rmSync(raw, { recursive: true, force: true })
}

await browser.close()
server.stop()
