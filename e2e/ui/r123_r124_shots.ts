// The owner's pictures for R-123 and R-124, from the real app with invented names and drawn pictures. The app is opened
// at a plain-http host name, as the owner opens it. Run from e2e/ui after building the binary and ui/dist:
// `bun r123_r124_shots.ts` (writes plan/media/r123-r124/).
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, type BrowserContext, type Page } from 'playwright-core'
import { REPO, startServer, USER_PASSWORD } from './harness'
import { landscape } from './landscape'
import { api, folder, register, upload, withExifDate, type Account } from './photos_data'

const OUT = join(REPO, 'plan/media/r123-r124')
mkdirSync(OUT, { recursive: true })

const server = await startServer()
process.on('exit', () => server.stop()) // also when a step fails
const url = server.url.replace('127.0.0.1', 'box.test')
const browser = await chromium.launch({ headless: true, args: ['--host-resolver-rules=MAP box.test 127.0.0.1'] })

await register(server.url, 'keeper', USER_PASSWORD) // the first account is the administrator: not one that is pictured
const maya = await register(server.url, 'Maya', USER_PASSWORD)
const ben = await register(server.url, 'Ben', USER_PASSWORD)
const benId = ((await (await api(server.url, '/auth/me', { token: ben.token })).json()) as { data: { id: string } }).data.id

const send = (path: string, body: unknown, method = 'POST') => api(server.url, path, { method, token: maya.token, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const share = async (fileId: string, to: string[] = []) => ((await (await send('/shares', { file_id: fileId, expires_at: null, recipient_ids: to })).json()) as { data: { id: string; token: string } }).data

const trip = await folder(server.url, maya, 'Lakeside Weekend')
await folder(server.url, maya, 'Saturday', trip)
const photos: string[] = []
const names = ['sunrise', 'pine trail', 'evening pier', 'morning swim', 'picnic', 'north shore', 'boathouse', 'first light', 'ridge walk', 'quiet bay']
for (const [i, name] of names.entries()) {
  const picture = withExifDate(await landscape(browser, 1200, 900, 20 + i * 34), `2026:06:${String(12 + Math.floor(i / 4)).padStart(2, '0')} ${10 + (i % 4)}:00:00`)
  photos.push(await upload(server.url, maya, `${name}.jpg`, picture, 'image/jpeg', trip))
}
await upload(server.url, maya, 'packing list.txt', Buffer.from('Tent, stove, rain jackets\n'), 'text/plain', trip)
const link = await share(trip)
const received = await share(trip, [benId])
const album = ((await (await send('/photos/albums', { name: 'Lakeside' })).json()) as { data: { id: string } }).data.id
await send(`/photos/albums/${album}/items`, { file_ids: photos.slice(0, 7) })

async function open(phone: boolean, who?: Account, init?: () => void): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ locale: 'en-US', colorScheme: 'light', viewport: phone ? { width: 390, height: 780 } : { width: 1200, height: 760 }, hasTouch: phone, isMobile: phone })
  context.setDefaultTimeout(12_000)
  if (init) await context.addInitScript(init)
  const page = await context.newPage()
  if (who) {
    await page.goto(`${url}/signin`)
    await page.locator('#identifier').fill(who.email)
    await page.locator('input[type=password]').fill(USER_PASSWORD)
    await page.locator('input[type=password]').press('Enter')
    await page.waitForURL('**/files**')
  }
  return { context, page }
}

async function shot(page: Page, name: string) {
  await page.waitForTimeout(900) // transitions and pictures
  await page.screenshot({ path: join(OUT, `${name}.jpg`), type: 'jpeg', quality: 72 })
}

/** Share dialog of the folder, then Copy Link. */
async function copyLink(page: Page, phone: boolean) {
  await page.goto(`${url}/files`)
  if (phone) await page.getByRole('button', { name: 'Select Lakeside Weekend', exact: true }).click()
  await page.getByRole('button', { name: 'Actions for Lakeside Weekend' }).click()
  await page.getByRole('menuitem', { name: 'Share' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox').waitFor()
  await dialog.getByRole('button', { name: 'Copy Link' }).click()
}

for (const phone of [false, true]) {
  const size = phone ? 'phone' : 'desktop'
  {
    const { context, page } = await open(phone, maya)
    await copyLink(page, phone)
    await page.getByText('Link copied').waitFor()
    await shot(page, `copied-${size}`)
    await context.close()
  }
  {
    // the browser refuses every way of copying
    const { context, page } = await open(phone, maya, () => (document.execCommand = () => false))
    await copyLink(page, phone)
    await page.getByRole('dialog').getByRole('status').waitFor()
    await shot(page, `refused-${size}`)
    await context.close()
  }
  for (const [name, path, who] of [['format-link', `/s/${link.token}`, undefined], ['format-shared', `/shared/with/${received.id}`, ben]] as const) {
    const { context, page } = await open(phone, who)
    await page.goto(url + path)
    await page.locator('.sf-hero button').click()
    await page.getByRole('dialog').getByRole('radio').first().waitFor()
    await shot(page, `${name}-${size}`)
    await context.close()
  }
  {
    const { context, page } = await open(phone)
    await page.goto(`${url}/s/${link.token}`)
    await page.locator('.sf-name[title="evening pier.jpg"]').click()
    await page.locator('dialog.pv img').first().waitFor()
    await shot(page, `strip-link-${size}`)
    await context.close()
  }
  for (const [name, path] of [['strip-album', `/photos/albums/${album}`], ['strip-timeline', '/photos']] as const) {
    const { context, page } = await open(phone, maya)
    await page.goto(url + path)
    await page.locator('.ph[role="option"] img').nth(2).waitFor()
    const tile = page.locator('.ph[role="option"]').nth(2)
    await (phone ? tile.click() : tile.dblclick())
    await page.locator('.lbs [aria-current="true"] img').waitFor()
    await shot(page, `${name}-${size}`)
    await context.close()
  }
  {
    const { context, page } = await open(phone, maya)
    await page.goto(`${url}/files`)
    await page.getByRole('button', { name: 'Upload', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Upload Folder' }).waitFor()
    await shot(page, `upload-menu-${size}`)
    await context.close()
  }
}

await browser.close()
server.stop()
