// The app as the owner uses it: at a plain-http home address (box.test, not localhost), where the browser gives a page no
// secure context. The main journeys on a desktop and a phone, with no error in the page, and what stands in for each
// thing that needs a secure context: the share sheet and the folder picker (separate downloads), the save picker (the
// archive is collected and saved), the Clipboard API (checked button by button in r123_copy.test.ts).
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, type Browser, type BrowserContext, type Download, type Page } from 'playwright-core'
import { t as translate } from './chat_stub'
import { FAKE_SDK } from './fake_maps'
import { ADMIN_PASSWORD, startServer, USER_PASSWORD, type Server } from './harness'
import { shot } from './media'
import { baseJpegs, folder, register, upload as put, withExifGps } from './photos_data'
import { gradientPng } from './png'
import { readZip } from './zip'

const t = (key: Parameters<typeof translate>[1], params?: Parameters<typeof translate>[2]) => translate('en', key, params)

let server: Server
let browser: Browser
let url: string
let jpeg: Buffer

beforeAll(async () => {
  server = await startServer({ MAPS_GOOGLE_API_KEY: 'FAKE_BROWSER_KEY' })
  url = server.url.replace('127.0.0.1', 'box.test')
  browser = await chromium.launch({ headless: true, args: ['--host-resolver-rules=MAP box.test 127.0.0.1'] })
  jpeg = (await baseJpegs(browser))[0]
}, 60_000)
afterAll(async () => {
  await browser?.close()
  server?.stop()
})

async function context(phone: boolean, errors: string[]): Promise<BrowserContext> {
  const ctx = await browser.newContext({ locale: 'en-US', viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 860 }, hasTouch: phone, isMobile: phone, acceptDownloads: true })
  ctx.setDefaultTimeout(12_000)
  await ctx.route(
    (address) => !address.href.startsWith(url),
    (route) => (route.request().url().startsWith('https://maps.googleapis.com/') ? route.fulfill({ contentType: 'application/javascript', body: FAKE_SDK }) : route.abort()),
  )
  ctx.on('page', (page) => {
    page.on('pageerror', (e) => errors.push(e.message))
    // 401 is the expected answer of the signed-out session probe and of the admin probe
    page.on('console', (m) => m.type() === 'error' && !m.text().includes('status of 401') && errors.push(m.text()))
  })
  return ctx
}

async function downloads(page: Page, count: number, press: () => Promise<unknown>): Promise<Record<string, Buffer>> {
  const got: Download[] = []
  const listen = (d: Download) => got.push(d)
  page.on('download', listen)
  await press()
  for (let i = 0; got.length < count && i < 100; i++) await page.waitForTimeout(100)
  page.off('download', listen)
  expect(got.length).toBe(count)
  return Object.fromEntries(await Promise.all(got.map(async (d) => [d.suggestedFilename(), readFileSync(await d.path())])))
}

const tile = (page: Page, name: string) => page.getByRole('option', { name: new RegExp(name.replace('.', '\\.')) })

async function upload(page: Page, item: 'upload.files' | 'upload.folder', files: Parameters<import('playwright-core').FileChooser['setFiles']>[0]) {
  await page.getByRole('button', { name: t('upload.menu'), exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('menuitem', { name: t(item), exact: true }).click()
  await (await chooser).setFiles(files)
  await page.locator('.up-h b', { hasText: t('upload.title.done') }).waitFor()
  await page.getByRole('button', { name: t('upload.close') }).click()
}

/** Selects the named tiles: a modifier click on a desktop, the tick on a phone. */
async function select(page: Page, names: string[], phone: boolean) {
  for (const [i, name] of names.entries()) {
    if (phone) await page.getByRole('button', { name: t('files.select_item', { name }), exact: true }).click()
    else await tile(page, name).click({ modifiers: i ? ['ControlOrMeta'] : [] })
  }
}

describe.each([false, true])('plain http (phone %p)', (phone) => {
  test('sign in, upload a file and a folder, preview, download, share, public link, Photos, album, map, Settings, Administration', async () => {
    const errors: string[] = []
    const who = phone ? 'phone-person' : 'desk-person'
    const ctx = await context(phone, errors)
    const page = await ctx.newPage()

    // register, sign out, sign in
    await page.goto(`${url}/register`)
    expect(await page.evaluate(() => [isSecureContext, typeof navigator.clipboard, typeof navigator.share, typeof (window as never as Record<string, unknown>).showDirectoryPicker, typeof (window as never as Record<string, unknown>).showSaveFilePicker])).toEqual([false, 'undefined', 'undefined', 'undefined', 'undefined'])
    await page.getByLabel(t('auth.display_name')).fill(who)
    await page.getByLabel(t('auth.email'), { exact: true }).fill(`${who}@example.test`)
    await page.getByLabel(t('auth.password'), { exact: true }).fill(USER_PASSWORD)
    await page.getByRole('button', { name: t('auth.register'), exact: true }).click()
    await page.getByText(t('files.empty.title')).waitFor()
    await page.goto(`${url}/settings`)
    await page.locator('#content').getByRole('button', { name: t('auth.sign_out') }).click()
    await page.getByLabel(t('auth.identifier')).fill(`${who}@example.test`)
    await page.getByLabel(t('auth.password'), { exact: true }).fill(USER_PASSWORD)
    await page.getByRole('button', { name: t('auth.sign_in'), exact: true }).click()
    await page.getByRole('heading', { name: t('settings.title') }).waitFor()
    // the session cookie must not be marked Secure, or the browser would drop it here
    const cookies = await ctx.cookies()
    expect(cookies.length).toBeGreaterThan(0)
    expect(cookies.filter((c) => !c.httpOnly || c.secure)).toEqual([])

    // upload a file, two more and a folder
    await page.goto(`${url}/files`)
    const png = gradientPng()
    await upload(page, 'upload.files', [
      { name: 'harbor.png', mimeType: 'image/png', buffer: png },
      { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('two tents\n') },
      { name: 'trip.jpg', mimeType: 'image/jpeg', buffer: withExifGps(jpeg, '2026:05:02 10:00:00', 25.033, 121.5654) },
    ])
    const dir = join(server.dir, who, 'Camping')
    mkdirSync(join(dir, 'Day 1'), { recursive: true })
    writeFileSync(join(dir, 'list.txt'), 'stove\n')
    writeFileSync(join(dir, 'Day 1', 'menu.txt'), 'eggs\n')
    await upload(page, 'upload.folder', dir)
    await tile(page, 'Camping').waitFor()

    // preview
    // a tap opens on a phone, a double click on a desktop
    await (phone ? tile(page, 'harbor.png').click() : tile(page, 'harbor.png').dblclick())
    const preview = page.getByRole('dialog', { name: t('preview.label', { name: 'harbor.png' }) })
    await preview.locator('img').first().waitFor()
    await preview.getByRole('button', { name: t('preview.close') }).click()
    await preview.waitFor({ state: 'hidden' })

    // one file; two files (no folder picker, no share sheet: one by one); a folder (no save picker: the archive is collected)
    await select(page, ['notes.txt'], phone)
    const one = await downloads(page, 1, () => page.getByRole('button', { name: t('download.action'), exact: true }).click())
    expect(one['notes.txt'].toString()).toBe('two tents\n')
    await page.goto(`${url}/files`)
    await select(page, ['notes.txt', 'harbor.png'], phone)
    const two = await downloads(page, 2, () => page.getByRole('button', { name: t('download.action'), exact: true }).click())
    expect(Object.keys(two).sort()).toEqual(['harbor.png', 'notes.txt'])
    expect(two['harbor.png'].equals(png)).toBe(true)
    await page.goto(`${url}/files`)
    await select(page, ['Camping'], phone)
    await page.getByRole('button', { name: t('download.action'), exact: true }).click()
    const ask = page.getByRole('dialog', { name: t('download.title') })
    const archive = await downloads(page, 1, () => ask.getByRole('button', { name: t('download.action'), exact: true }).click())
    expect([...readZip(Object.values(archive)[0]).keys()].sort()).toEqual(['Camping/Day 1/menu.txt', 'Camping/list.txt'])

    // share the folder, copy the link, open it as a stranger and download from it
    await page.goto(`${url}/files`)
    if (phone) await select(page, ['Camping'], phone)
    await page.getByRole('button', { name: t('files.actions', { name: 'Camping' }) }).click()
    await page.getByRole('menuitem', { name: t('share.action') }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: t('share.create_link'), exact: true }).click()
    const link = await dialog.getByRole('textbox').inputValue()
    expect(link).toStartWith(`${url}/s/`)
    await dialog.getByRole('button', { name: t('share.copy_link') }).click()
    await page.getByText(t('share.link_copied')).waitFor()
    const guest = await context(phone, errors)
    const stranger = await guest.newPage()
    await stranger.goto(link)
    await stranger.locator('.sf-name[title="list.txt"]').waitFor()
    await stranger.locator('.sf-hero button', { hasText: t('sf.download_all') }).click()
    const pick = stranger.getByRole('dialog', { name: t('download.title') })
    const all = await downloads(stranger, 1, () => pick.getByRole('button', { name: t('download.action'), exact: true }).click())
    expect(Object.keys(all)).toEqual(['Camping.zip'])
    await guest.close()

    // Photos: the viewer and its strip, an album, the map
    await page.goto(`${url}/photos`)
    await page.locator('.ph[role="option"] img').first().waitFor()
    const photo = page.locator('.ph[role="option"]').first()
    await (phone ? photo.click() : photo.dblclick())
    await page.locator('.lbs [aria-current="true"] img').waitFor()
    await page.keyboard.press('Escape')
    await page.locator('.lightbox').waitFor({ state: 'detached' })

    await page.goto(`${url}/photos/albums`)
    await page.locator('.bar button[aria-haspopup="menu"]').click()
    await page.getByRole('menuitem', { name: t('al.new_menu') }).click()
    await page.getByRole('dialog').getByLabel(t('al.name')).fill('Coast')
    await page.getByRole('dialog').getByRole('button', { name: t('al.create'), exact: true }).click()
    await page.getByRole('button', { name: t('al.add_photos') }).first().click()
    const picker = page.getByRole('dialog')
    await picker.getByRole('option').first().click()
    await picker.getByRole('button', { name: t('al.add_n.one', { n: 1 }) }).click()
    await page.locator('.ph[role="option"] img').first().waitFor()
    await shot(page, `plain-http-album-${phone ? 'phone' : 'desktop'}`, 'r123')

    await page.goto(`${url}/photos`)
    await page.getByRole('radio', { name: t('view.map'), exact: true }).click()
    await page.getByRole('button', { name: t('map.turn_on') }).click()
    await page.locator('.mp-pins .mp-pin').first().waitFor()

    // Settings and Administration
    await page.goto(`${url}/settings`)
    await page.getByRole('heading', { name: t('settings.title') }).waitFor()
    await page.goto(`${url}/admin`)
    await page.getByRole('textbox', { name: t('pw.title') }).fill(ADMIN_PASSWORD)
    await page.getByRole('button', { name: t('pw.go') }).click()
    await page.getByRole('heading', { name: t('ad.storage') }).waitFor()

    expect(errors).toEqual([])
    await ctx.close()
  }, 120_000)
})

// R-123: without a save picker the archive is collected in the page, which can be stopped and can break off.
test('an archive on its way is shown, Cancel saves nothing, and a broken one says so', async () => {
  const box = await startServer()
  const address = box.url.replace('127.0.0.1', 'box.test')
  const ctx = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 860 }, acceptDownloads: true })
  ctx.setDefaultTimeout(12_000)
  try {
    const owner = await register(box.url, 'archive-person', USER_PASSWORD)
    const camping = await folder(box.url, owner, 'Camping')
    await put(box.url, owner, 'big.bin', randomBytes(12_000_000), 'application/octet-stream', camping)
    expect((await ctx.request.post(`${address.replace('box.test', '127.0.0.1')}/api/v1/auth/login`, { data: { identifier: owner.email, password: USER_PASSWORD } })).status()).toBe(200)
    await ctx.addCookies((await ctx.cookies()).map((cookie) => ({ ...cookie, domain: 'box.test' })))
    const page = await ctx.newPage()
    await page.goto(`${address}/files`)
    let saved = 0
    page.on('download', () => saved++)
    // About 8 s for the archive, and more of it than the sockets between the server and the browser can hold.
    const network = await ctx.newCDPSession(page)
    await network.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: 1_500_000, uploadThroughput: -1 })

    await select(page, ['Camping'], false)
    await page.getByRole('button', { name: t('download.action'), exact: true }).click()
    const ask = page.getByRole('dialog', { name: t('download.title') })
    const go = ask.getByRole('button', { name: t('download.action'), exact: true })
    await go.click()
    await ask.getByText(t('sf.preparing')).waitFor()
    await ask.getByText(/received$/).waitFor()
    expect(await go.isDisabled()).toBe(true)
    expect(await ask.getByRole('button', { name: t('files.cancel') }).evaluate((e) => e === document.activeElement)).toBe(true)
    expect(await ask.getByRole('radio').first().isDisabled()).toBe(true)
    await shot(page, 'plain-http-archive-working', 'r123')
    const stopped = page.waitForEvent('requestfailed', (request) => request.url().endsWith('/files/download'))
    await ask.getByRole('button', { name: t('files.cancel') }).click()
    await stopped
    await ask.waitFor({ state: 'hidden' })
    await page.waitForTimeout(10_000)
    expect(saved).toBe(0)
    expect(await page.locator('.toast').count()).toBe(0)

    // The server dies midway. (Asked to stop, it would first finish sending what is under way.)
    await page.getByRole('button', { name: t('download.action'), exact: true }).click()
    await go.click()
    await ask.getByText(/received$/).waitFor()
    box.stop('SIGKILL')
    await ask.getByRole('alert').getByText(t('error.DOWNLOAD_INCOMPLETE')).waitFor()
    expect(await go.isEnabled()).toBe(true)
    expect(await go.evaluate((e) => e === document.activeElement)).toBe(true)
    await shot(page, 'plain-http-archive-broken', 'r123')
    expect(saved).toBe(0)
  } finally {
    await ctx.close()
    box.stop()
  }
}, 60_000)

// R-123: Esc in the dialog is Cancel. The selection the dialog came from stays, so nothing takes the dialog away unasked.
test('Esc in the archive dialog of Photos and of the map stops it, saves nothing and keeps the selection', async () => {
  const errors: string[] = []
  const owner = await register(server.url, 'escape-person', USER_PASSWORD)
  // More than the smallest download limit of Settings (250 MB), so that they leave as an archive.
  for (const [i, name] of ['first.jpg', 'second.jpg'].entries()) await put(server.url, owner, name, Buffer.concat([withExifGps(jpeg, `2026:05:0${i + 1} 10:00:00`, 25.033, 121.5654), randomBytes(130_000_000)]), 'image/jpeg')
  const ctx = await context(false, errors)
  // not on the blank page a new tab starts with, which has no storage
  await ctx.addInitScript(() => location.protocol === 'http:' && localStorage.setItem('download.limit', '250000000'))
  try {
    expect((await ctx.request.post(`${server.url}/api/v1/auth/login`, { data: { identifier: owner.email, password: USER_PASSWORD } })).status()).toBe(200)
    await ctx.addCookies((await ctx.cookies()).map((cookie) => ({ ...cookie, domain: 'box.test' })))
    const page = await ctx.newPage()
    let saved = 0
    page.on('download', () => saved++)
    const network = await ctx.newCDPSession(page)
    const throttle = (downloadThroughput: number) => network.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput, uploadThroughput: -1 })
    const ask = page.getByRole('dialog', { name: t('download.title') })

    /** Starts the archive of the two selected photos, presses Esc on its way and looks at what is left. */
    const escape = async (count: ReturnType<Page['locator']>, press: () => Promise<void>) => {
      const selected = t('photos.selected.other', { n: 2 })
      await count.filter({ hasText: selected }).waitFor()
      await throttle(1_500_000)
      await press()
      await ask.getByRole('button', { name: t('download.action'), exact: true }).click()
      await ask.getByText(/received$/).waitFor()
      const stopped = page.waitForEvent('requestfailed', (request) => request.url().endsWith('/files/download'))
      await page.keyboard.press('Escape')
      await stopped
      await ask.waitFor({ state: 'hidden' })
      expect(await count.textContent()).toContain(selected)
      await throttle(-1)
    }

    await page.goto(`${url}/photos`)
    await page.locator('.ph img.in').first().waitFor()
    for (const i of [0, 1]) await page.getByRole('option').nth(i).locator('.tk').click()
    // in Photos the action is in the menu of the selection bar, on the map it has its own button
    await escape(page.locator('.selbar .count'), async () => {
      await page.locator('.selbar').getByRole('button', { name: t('photos.more'), exact: true }).click()
      await page.getByRole('menuitem', { name: t('download.action'), exact: true }).click()
    })
    // with no dialog the key is the view's again
    await page.keyboard.press('Escape')
    await page.locator('.selbar').waitFor({ state: 'hidden' })

    await page.getByRole('radio', { name: t('view.map'), exact: true }).click()
    await page.getByRole('button', { name: t('map.turn_on'), exact: true }).click()
    await page.locator('.mp-pins .mp-pin').first().waitFor()
    await page.locator('.sp').getByRole('button', { name: t('split.select_area'), exact: true }).click()
    await escape(page.locator('.sp-count'), () => page.locator('.sp').getByRole('button', { name: t('download.action'), exact: true }).click())

    // long enough for the archive to have arrived had it gone on
    await page.waitForTimeout(3_000)
    expect(saved).toBe(0)
    expect(errors).toEqual([])
  } finally {
    await ctx.close()
  }
}, 120_000)
