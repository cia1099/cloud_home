// R-121 Google Photos import from Takeout (design/import-spec.md sections 3 and 4). The export is made up: drawn
// pictures, invented names, the coordinates of a spot in the open sea. It has not been compared with a real export.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { Browser, BrowserContextOptions, Locator, Page } from 'playwright-core'
import { translate, type Locale } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { dropFiles, slowUploads } from './drop'
import { ENGINES, launch, startServer, USER_PASSWORD, type Engine, type Server } from './harness'
import { shot, shotElement } from './media'
import { api, baseJpegs, register, upload, folder, type Account } from './photos_data'

const t = (key: MessageKey, params?: Record<string, string | number>, locale: Locale = 'en') => translate(locale, key, params)

let server: Server
let users = 0
let jpegs: Buffer[]
const browsers = new Map<Engine, Browser>()

beforeAll(async () => {
  server = await startServer()
  for (const engine of ENGINES) browsers.set(engine, await launch(engine))
  jpegs = await baseJpegs(browsers.values().next().value!)
}, 120_000)

afterAll(async () => {
  for (const browser of browsers.values()) await browser.close()
  server?.stop()
})

/** A new account for each test, so that every one starts with an empty drive, on the Photos page. */
async function open(engine: Engine, options: BrowserContextOptions = {}): Promise<{ page: Page; who: Account }> {
  const who = await register(server.url, `taker${++users}`, USER_PASSWORD)
  const context = await browsers.get(engine)!.newContext({ locale: 'en-US', timezoneId: 'Europe/Berlin', viewport: { width: 1280, height: 800 }, ...options })
  context.setDefaultTimeout(20_000)
  expect((await context.request.post(server.url + '/api/v1/auth/login', { data: { identifier: who.email, password: USER_PASSWORD } })).status()).toBe(200)
  const page = await context.newPage()
  await page.goto(server.url + '/photos')
  await page.locator('.fpage h1').waitFor()
  return { page, who }
}

const Y = 'Takeout/Google Photos/Photos from 2019'
const A = 'Takeout/Google Photos/Sea trip'

const data = (title: string, at: string, more: Record<string, unknown> = {}) => JSON.stringify({ title, photoTakenTime: { timestamp: String(Date.parse(at) / 1000) }, geoData: { latitude: 0, longitude: 0 }, ...more })

/** Path → text of a data file, or the bytes of a photo or video. */
function takeout(): Record<string, Buffer | string> {
  const winter = data('winter.jpg', '2019-01-31T23:30:00Z', { favorited: true, description: 'made up', geoData: { latitude: 35.5, longitude: -40.25 } })
  return {
    [`${Y}/winter.jpg`]: jpegs[0],
    [`${Y}/winter.jpg.json`]: winter,
    [`${Y}/summer.jpg`]: jpegs[1],
    [`${Y}/summer.jpg.supplemental-metadata.json`]: data('summer.jpg', '2019-07-31T22:30:00Z'),
    [`${Y}/IMG.jpg`]: jpegs[2],
    [`${Y}/IMG(1).jpg`]: jpegs[3],
    [`${Y}/IMG.jpg.json`]: data('IMG.jpg', '2019-05-05T10:00:00Z'),
    [`${Y}/IMG.jpg(1).json`]: data('IMG.jpg', '2019-05-06T10:00:00Z'),
    [`${Y}/IMG-edited.jpg`]: jpegs[4],
    [`${Y}/clip.mp4`]: Buffer.from('not really a film'),
    [`${Y}/plain.jpg`]: jpegs[5],
    [`${Y}/binned.jpg`]: jpegs[6],
    [`${Y}/binned.jpg.json`]: data('binned.jpg', '2019-05-05T10:00:00Z', { trashed: true }),
    [`${A}/metadata.json`]: JSON.stringify({ title: 'Sea trip' }),
    [`${A}/winter.jpg`]: jpegs[0],
    [`${A}/winter.jpg.json`]: winter,
    'Takeout/archive_browser.html': '<html></html>',
  }
}
/** Six photos and one video: the album copy, the trashed one and the data files are not uploaded. */
const UPLOADED = ['IMG(1).jpg', 'IMG-edited.jpg', 'IMG.jpg', 'clip.mp4', 'plain.jpg', 'summer.jpg', 'winter.jpg']

const drop = (page: Page, tree: Record<string, Buffer | string> = takeout()) =>
  dropFiles(
    page,
    Object.entries(tree).map(([path, content]) => ({ path, content: Buffer.from(content).toString('base64') })),
    Date.UTC(2024, 4, 5, 12),
  )

interface Item {
  id: string
  name: string
  file_type: 'file' | 'folder'
  updated_at: string
}

/** Every item of the drive by `path` (folders end in a slash). */
async function tree(who: Account, parent: string | null = null, prefix = ''): Promise<Map<string, Item>> {
  const response = await api(server.url, `/files${parent ? `?parent_id=${parent}` : ''}`, { token: who.token })
  const out = new Map<string, Item>()
  for (const item of ((await response.json()) as { data: { items: Item[] } }).data.items) {
    const path = prefix + item.name + (item.file_type === 'folder' ? '/' : '')
    out.set(path, item)
    if (item.file_type === 'folder') for (const [name, child] of await tree(who, item.id, path)) out.set(name, child)
  }
  return out
}
const files = async (who: Account) => [...(await tree(who)).keys()].filter((path) => !path.endsWith('/')).sort()

const get = async <T>(who: Account, path: string) => ((await (await api(server.url, path, { token: who.token })).json()) as { data: T }).data
interface Photo {
  name: string
  taken_at: string
  taken_source: string
  favorite: boolean
  gps: { latitude: number; longitude: number } | null
}
const photos = async (who: Account, query = '') => (await get<{ items: Photo[] }>(who, `/photos?limit=500${query}`)).items
async function albums(who: Account): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {}
  for (const album of await get<{ id: string; name: string }[]>(who, '/photos/albums')) out[album.name] = (await photos(who, `&album=${album.id}`)).map((p) => p.name).sort()
  return out
}
const byMonth = (who: Account) =>
  api(server.url, '/me/photos-settings', { method: 'PATCH', token: who.token, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ organize_by_month: true }) })

const panel = (page: Page) => page.locator('section.up')
const titled = (page: Page, text: string) => panel(page).locator('.up-h b', { hasText: text }).waitFor()
const row = (page: Page) => panel(page).locator('.up-row')
const sheet = (page: Page) => page.getByRole('dialog', { name: t('gp.title') })
/** WebKit on a locked screen delivers the mouse to the wrong place, so there the event is dispatched. */
const press = (page: Page, target: Locator) => (page.context().browser()!.browserType().name() === 'webkit' ? target.dispatchEvent('click') : target.click())
const button = (within: Page | Locator, key: MessageKey, locale: Locale = 'en') => within.getByRole('button', { name: t(key, undefined, locale), exact: true })
/** The value of a fact of the sheet or the summary. */
const fact = (page: Page, key: MessageKey) => page.locator('dialog .fact', { has: page.locator('dt', { hasText: new RegExp(`^${t(key)}$`) }) }).locator('dd').first()
const imported = (n: number) => translate('en', n === 1 ? 'gp.imported.one' : 'gp.imported.other', { n })

/** The sheet's counts are in: Import can be pressed. */
async function confirm(page: Page): Promise<void> {
  await sheet(page).locator('button.primary:enabled').waitFor()
  await press(page, button(sheet(page), 'gp.import'))
  await sheet(page).waitFor({ state: 'detached' })
}

describe.each([...ENGINES])('R-121 in %s', (engine) => {
  test('a full import: each photo once, with date and place, albums, favorites, videos and a summary; then again', async () => {
    const { page, who } = await open(engine)
    await byMonth(who)
    await drop(page)
    await sheet(page).locator('button.primary:enabled').waitFor()
    expect(await fact(page, 'gp.photos').innerText()).toBe('6')
    expect(await fact(page, 'gp.videos').innerText()).toBe('1')
    expect(await fact(page, 'gp.albums').innerText()).toBe('1')
    expect(await fact(page, 'gp.favorites').innerText()).toBe('1')
    expect(await sheet(page).locator('dt', { hasText: t('gp.there') }).count()).toBe(0)
    // Import has the focus: Return starts it.
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe(t('gp.import'))
    await shot(page, `${engine}-sheet`, 'R-121')
    await page.keyboard.press('Enter')

    await titled(page, t('gp.done'))
    expect(await row(page).innerText()).toContain(imported(7))
    // The summary waits to be asked for.
    expect(await page.locator('dialog').count()).toBe(0)
    await shot(page, `${engine}-finished`, 'R-121')

    expect((await files(who)).map((path) => path.split('/').pop()).sort()).toEqual(UPLOADED)
    const all = await tree(who)
    // Berlin: half an hour before midnight UTC is the next day, in winter and in summer.
    expect(all.has('Photos/2019/02/winter.jpg')).toBe(true)
    expect(all.has('Photos/2019/08/summer.jpg')).toBe(true)
    expect(all.has('Photos/2024/05/clip.mp4')).toBe(true)
    const of = Object.fromEntries((await photos(who)).map((p) => [p.name, p]))
    expect(of['winter.jpg']).toMatchObject({ taken_at: '2019-02-01T00:30:00Z', taken_source: 'import', favorite: true })
    expect(of['winter.jpg'].gps!.latitude).toBeCloseTo(35.5, 4)
    expect(of['winter.jpg'].gps!.longitude).toBeCloseTo(-40.25, 4)
    expect(of['summer.jpg']).toMatchObject({ taken_at: '2019-08-01T00:30:00Z', taken_source: 'import', gps: null })
    expect(of['IMG(1).jpg'].taken_at).toBe('2019-05-06T12:00:00Z')
    expect(of['IMG-edited.jpg'].taken_at).toBe('2019-05-05T12:00:00Z')
    expect(await albums(who)).toEqual({ 'Sea trip': ['winter.jpg'] })

    await press(page, button(page, 'gp.show_summary'))
    const summary = page.getByRole('dialog', { name: t('gp.sum.title') })
    await summary.waitFor()
    expect(await fact(page, 'gp.photos').innerText()).toBe('6')
    expect(await fact(page, 'gp.videos').innerText()).toBe('1')
    expect(await fact(page, 'gp.albums').innerText()).toBe('1')
    expect(await fact(page, 'gp.favorites').innerText()).toBe('1')
    expect(await fact(page, 'gp.sum.trash').innerText()).toBe('1')
    expect(await summary.innerText()).toContain(translate('en', 'gp.sum.desc.one'))
    await press(page, summary.locator('summary', { hasText: t('gp.sum.nojson') }))
    await summary.getByText('Photos from 2019/plain.jpg').waitFor()
    await press(page, summary.locator('summary', { hasText: t('gp.sum.other') }))
    await summary.getByText('Takeout/archive_browser.html').waitFor()
    await shot(page, `${engine}-summary`, 'R-121')
    await press(page, summary.getByRole('link', { name: t('st.show_in_drive') }))
    await page.waitForURL(`**/files/${all.get('Photos/')!.id}`)

    // The second run: everything is there, albums and favorites are written again without harm.
    await page.goto(server.url + '/photos')
    await page.locator('.fpage h1').waitFor()
    await drop(page)
    await sheet(page).locator('button.primary:enabled').waitFor()
    expect(await fact(page, 'gp.there').innerText()).toBe('7')
    expect(await fact(page, 'gp.size').innerText()).toBe('0 bytes')
    expect(await sheet(page).innerText()).toContain(translate('en', 'gp.albums.exist.one'))
    await shot(page, `${engine}-again`, 'R-121')
    await confirm(page)
    await titled(page, t('gp.done'))
    expect((await files(who)).length).toBe(7)
    expect(await albums(who)).toEqual({ 'Sea trip': ['winter.jpg'] })
    expect((await photos(who, '&favorite=true')).map((p) => p.name)).toEqual(['winter.jpg'])

    // The info panel says where the date came from.
    await page.goto(server.url + '/photos')
    // Newest first: the one without Google's data (file date 2024), then the summer photo.
    const tile = page.locator('.ph[role="option"]').nth(1)
    await (engine === 'webkit' ? tile.dispatchEvent('dblclick') : tile.dblclick())
    await page.waitForURL((url) => url.searchParams.has('p'))
    await press(page, page.getByRole('button', { name: t('photos.info') }).first())
    await page.getByText(t('photos.src.import')).waitFor()
    await shot(page, `${engine}-info`, 'R-121')
    await page.context().close()
  }, 120_000)

  test('stopped, and continued', async () => {
    const { page, who } = await open(engine)
    await slowUploads(page, 2500)
    await drop(page)
    await confirm(page)
    await panel(page).getByText(/^2 of 7 items/).waitFor()
    expect(await panel(page).locator('.up-h b').innerText()).toBe(translate('en', 'gp.active.other', { n: 5 }))
    await shot(page, `${engine}-running`, 'R-121')
    await press(page, button(panel(page), 'gp.stop'))
    const ask = page.getByRole('dialog', { name: t('gp.stop.title') })
    await ask.getByText(t('gp.stop.text')).waitFor()
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe(t('gp.stop.keep'))
    await shot(page, `${engine}-stopask`, 'R-121')
    await press(page, button(ask, 'gp.stop.confirm'))
    await titled(page, t('gp.stopped'))
    await shot(page, `${engine}-stopped`, 'R-121')
    const before = (await files(who)).length
    expect(before).toBeGreaterThan(0)
    expect(before).toBeLessThan(7)
    expect(await albums(who)).toEqual({})

    await press(page, button(page, 'upload.continue'))
    await titled(page, t('gp.done'))
    expect((await files(who)).map((path) => path.split('/').pop()).sort()).toEqual(UPLOADED)
    expect(await albums(who)).toEqual({ 'Sea trip': ['winter.jpg'] })
    await page.context().close()
  }, 120_000)

  test('after a closed tab, adding the export again sends only what is missing', async () => {
    const { page, who } = await open(engine)
    await slowUploads(page, 700)
    await drop(page)
    await confirm(page)
    await panel(page).getByText(/^2 of 7 items/).waitFor()
    page.once('dialog', (dialog) => void dialog.accept())
    await page.reload()
    await page.locator('.fpage h1').waitFor()
    const before = (await files(who)).length
    expect(before).toBeLessThan(7)
    await drop(page)
    await sheet(page).locator('button.primary:enabled').waitFor()
    expect(await fact(page, 'gp.there').innerText()).toBe(String(before))
    await confirm(page)
    await titled(page, t('gp.done'))
    expect((await files(who)).length).toBe(7)
    expect(await albums(who)).toEqual({ 'Sea trip': ['winter.jpg'] })
    await page.context().close()
  }, 120_000)

  test('a box that goes away pauses the import; a failed file is counted and retried', async () => {
    const { page, who } = await open(engine)
    await slowUploads(page, 600)
    await drop(page)
    await confirm(page)
    await panel(page).getByText(/^2 of 7 items/).waitFor()
    await page.context().setOffline(true)
    await titled(page, t('gp.paused'))
    await panel(page).locator('.st', { hasText: t('upload.paused.offline') }).waitFor()
    await shot(page, `${engine}-paused`, 'R-121')
    await page.context().setOffline(false)
    await titled(page, t('gp.done'))
    expect((await files(who)).length).toBe(7)

    const second = await open(engine)
    await second.page.route('**/api/v1/files/upload', (route) => route.fulfill({ status: 500, json: { error: { code: 'INTERNAL_ERROR', message: 'x' } } }))
    await drop(second.page)
    await confirm(second.page)
    await titled(second.page, translate('en', 'gp.partial.other', { n: 7 }))
    await shot(second.page, `${engine}-partial`, 'R-121')
    await press(second.page, button(second.page, 'gp.show_summary'))
    const summary = second.page.getByRole('dialog', { name: t('gp.sum.title') })
    expect(await summary.innerText()).toContain('Photos from 2019/winter.jpg')
    await shot(second.page, `${engine}-summary-failed`, 'R-121')
    await second.page.unrouteAll({ behavior: 'wait' })
    await press(second.page, button(summary, 'upload.retry_failed'))
    await titled(second.page, t('gp.done'))
    expect((await files(second.who)).length).toBe(7)
    expect(await albums(second.who)).toEqual({ 'Sea trip': ['winter.jpg'] })
    await page.context().close()
    await second.page.context().close()
  }, 120_000)

  test('what is not a complete export: zip files, no Google data, parts missing, a full drive, plain photos', async () => {
    const { page, who } = await open(engine)
    await drop(page, { 'takeout-20261201T000000Z-001.zip': 'PK' })
    const zips = page.getByRole('dialog', { name: t('gp.zip.title') })
    await zips.waitFor()
    await shot(page, `${engine}-zip`, 'R-121')
    await press(page, button(zips, 'gp.zip.ok'))
    await zips.waitFor({ state: 'detached' })

    await drop(page, { 'Takeout/Google Photos/Trip/a.jpg': jpegs[7] })
    await sheet(page).getByText(t('gp.nodata')).waitFor()
    expect(await sheet(page).locator('dt', { hasText: t('gp.albums') }).count()).toBe(0)
    await shot(page, `${engine}-nodata`, 'R-121')
    await press(page, button(sheet(page), 'files.cancel'))

    await drop(page, { ...takeout(), [`${Y}/gone.jpg.json`]: data('gone.jpg', '2019-05-05T10:00:00Z'), 'takeout-002.zip': 'PK' })
    await sheet(page).getByText(t('gp.missing.title')).waitFor()
    await shot(page, `${engine}-missing`, 'R-121')
    await press(page, button(sheet(page), 'files.cancel'))

    await page.route('**/api/v1/usage', async (route) => {
      const response = await route.fetch()
      const body = (await response.json()) as { data: { volume_available_bytes: number } }
      body.data.volume_available_bytes = 1000
      await route.fulfill({ response, json: body })
    })
    await drop(page)
    await sheet(page).locator('.notice').filter({ hasText: /not enough space/i }).waitFor()
    expect(await button(sheet(page), 'gp.import').isDisabled()).toBe(true)
    await shot(page, `${engine}-space`, 'R-121')
    await page.keyboard.press('Escape')
    await sheet(page).waitFor({ state: 'detached' })
    await page.unrouteAll({ behavior: 'wait' })
    expect(await files(who)).toEqual([])

    // Photos that are no export are uploaded as before.
    await drop(page, { 'Holiday/a.jpg': jpegs[8] })
    await titled(page, t('upload.title.done'))
    expect(await files(who)).toEqual(['Photos/Holiday/a.jpg'])
    await page.context().close()
  }, 120_000)

  test('Settings › Photos asks before anything is sent, also for a folder that is no export', async () => {
    const { page, who } = await open(engine)
    const dir = mkdtempSync(join(tmpdir(), 'ch-takeout-'))
    try {
      for (const [path, content] of Object.entries(takeout())) {
        mkdirSync(dirname(join(dir, path)), { recursive: true })
        writeFileSync(join(dir, path), content)
      }
      await page.goto(server.url + '/settings')
      await page.getByText(t('gp.set.hint')).waitFor()
      await shotElement(page.locator('#photos'), `${engine}-settings`, 'R-121')
      const choose = async (folder: string, content: Record<string, Buffer | string>) => {
        for (const [name, bytes] of Object.entries(content)) {
          mkdirSync(join(dir, folder), { recursive: true })
          writeFileSync(join(dir, folder, name), bytes)
        }
        await page.locator('input[webkitdirectory]').setInputFiles(join(dir, folder))
        await sheet(page).waitFor()
      }

      // Nothing to import: the sheet says so, and Import stays off.
      await choose('Documents', { 'notes.txt': 'x' })
      await sheet(page).locator('dt', { hasText: t('gp.size') }).waitFor()
      await sheet(page).getByRole('status').filter({ hasText: t('gp.intro') }).waitFor()
      expect(await button(sheet(page), 'gp.import').isDisabled()).toBe(true)
      await press(page, button(sheet(page), 'files.cancel'))
      await sheet(page).waitFor({ state: 'detached' })

      // Ordinary pictures: the state without Google's data, and nothing is sent until Import.
      await choose('Holiday', { 'a.jpg': jpegs[7], 'b.jpg': jpegs[8] })
      await sheet(page).getByText(t('gp.nodata')).waitFor()
      await shot(page, `${engine}-settings-ordinary`, 'R-121')
      await press(page, button(sheet(page), 'files.cancel'))
      await sheet(page).waitFor({ state: 'detached' })
      expect(await files(who)).toEqual([])
      expect(await panel(page).count()).toBe(0)

      // A complete export: the sheet is as tall while counting as with the numbers in it.
      let release = () => {}
      const held = new Promise<void>((resolve) => (release = resolve))
      await page.route('**/api/v1/usage', async (route) => {
        await held
        await route.continue()
      })
      const whole = takeout()
      // One of each row: a favorite photo, a video and an album.
      await choose('Complete', { 'winter.jpg': whole[`${A}/winter.jpg`]!, 'winter.jpg.json': whole[`${A}/winter.jpg.json`]!, 'metadata.json': whole[`${A}/metadata.json`]!, 'clip.mp4': whole[`${Y}/clip.mp4`]! })
      await sheet(page).locator('.fact .wait').first().waitFor()
      await page.waitForTimeout(600)
      const counting = (await sheet(page).boundingBox())!.height
      release()
      await sheet(page).locator('button.primary:enabled').waitFor()
      const counted = (await sheet(page).boundingBox())!.height
      expect(Math.abs(counted - counting)).toBeLessThanOrEqual(1)
      await press(page, button(sheet(page), 'files.cancel'))
      await sheet(page).waitFor({ state: 'detached' })

      await page.locator('input[webkitdirectory]').setInputFiles(join(dir, 'Takeout'))
      await confirm(page)
      await titled(page, t('gp.done'))
      expect((await files(who)).map((path) => path.split('/').pop()).sort()).toEqual(UPLOADED)
      // Return in the summary closes it.
      await press(page, button(panel(page), 'gp.show_summary'))
      const done = button(page.locator('dialog'), 'share.done')
      await done.waitFor()
      expect(await done.evaluate((e) => e === document.activeElement)).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
      await page.context().close()
    }
  }, 120_000)

  test('sheet, panel and summary on a phone and a desktop, light and dark, in three languages', async () => {
    for (const [width, scheme, locale, tag] of [
      [390, 'light', 'en', 'en-US'],
      [390, 'dark', 'zh-Hant', 'zh-TW'],
      [1280, 'light', 'zh-Hans', 'zh-CN'],
      [1280, 'dark', 'en', 'en-US'],
    ] as const) {
      const { page, who } = await open(engine, { viewport: { width, height: width === 390 ? 844 : 800 }, colorScheme: scheme, locale: tag })
      const name = `${engine}-${width}-${scheme}-${locale}`
      const fits = async (target: Locator) => {
        const box = (await target.boundingBox())!
        expect(box.x).toBeGreaterThanOrEqual(0)
        expect(box.x + box.width).toBeLessThanOrEqual(width)
        expect(box.y + box.height).toBeLessThanOrEqual(width === 390 ? 844 : 800)
      }
      await slowUploads(page, 2500)
      await drop(page, { ...takeout(), 'takeout-002.zip': 'PK' })
      const dialog = page.locator('dialog')
      await dialog.locator('button.primary:enabled').waitFor()
      await page.waitForTimeout(600) // the sheet rises
      await fits(dialog)
      await shot(page, `${name}-sheet`, 'R-121')
      await press(page, button(dialog, 'gp.import', locale))
      await panel(page).locator('.pbar').waitFor()
      await panel(page).getByText(/2 (of|\/) 7/).waitFor()
      await fits(panel(page))
      await shot(page, `${name}-running`, 'R-121')
      await press(page, button(panel(page), 'gp.stop', locale))
      await press(page, button(page.locator('dialog'), 'gp.stop.confirm', locale))
      await titled(page, t('gp.stopped', undefined, locale))
      await shot(page, `${name}-stopped`, 'R-121')
      await press(page, button(panel(page), 'upload.continue', locale))
      await titled(page, t('gp.done', undefined, locale))
      await shot(page, `${name}-finished`, 'R-121')
      await press(page, button(panel(page), 'gp.show_summary', locale))
      await page.locator('dialog').waitFor()
      await page.waitForTimeout(600)
      await fits(page.locator('dialog'))
      await shot(page, `${name}-summary`, 'R-121')
      expect((await files(who)).length).toBe(7)
      await page.context().close()
    }
  }, 240_000)
})

test('10,000 photos already on the box: the export is read and compared, and the page stays responsive', async () => {
  const { page, who } = await open('chromium')
  const photosFolder = await folder(server.url, who, 'Photos')
  let next = 0
  await Promise.all(
    Array.from({ length: 16 }, async () => {
      for (let i = next++; i < 10_000; i = next++) await upload(server.url, who, `P${i}.jpg`, Buffer.alloc(4), 'image/jpeg', photosFolder)
    }),
  )
  const library: Record<string, Buffer | string> = {}
  for (let i = 0; i < 10_000; i++) {
    library[`${Y}/P${i}.jpg`] = Buffer.alloc(4)
    library[`${Y}/P${i}.jpg.json`] = data(`P${i}.jpg`, '2019-05-05T10:00:00Z', { favorited: i % 100 === 0 })
  }
  const report: Record<string, number> = {}
  let started = Date.now()
  await drop(page, library)
  await sheet(page).waitFor({ timeout: 90_000 })
  report['drop to sheet, ms'] = Date.now() - started
  await sheet(page).locator('button.primary:enabled').waitFor({ timeout: 90_000 })
  report['drop to all counts, ms'] = Date.now() - started
  expect(await fact(page, 'gp.there').innerText()).toBe('10,000')
  started = Date.now()
  await press(page, button(sheet(page), 'gp.import'))
  await titled(page, t('gp.done'))
  report['Import to finished with nothing to send, ms'] = Date.now() - started
  console.log(report)
  expect(await fact(page, 'gp.there').count()).toBe(0)
  expect((await photos(who, '&favorite=true')).length).toBe(100)
  expect(report['drop to all counts, ms']).toBeLessThan(30_000)
  await page.context().close()
}, 400_000)
