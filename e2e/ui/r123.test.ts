// R-123 in a real browser against the real server: a shared folder opened by a public link (no cookie) and by a
// recipient. Browsing, previews, downloads (the saved bytes are compared), ended shares, a busy box, large folders,
// narrow phones, Shared with You, and attempts to get out of the shared folder.
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import { mkdirSync, readFileSync } from 'node:fs'
import { connect, type Socket } from 'node:net'
import { join } from 'node:path'
import type { Browser, BrowserContext, Download, Locator, Page } from 'playwright-core'
import type { Locale } from '../../ui/src/i18n/locale'
import { BROWSER_LANG, t } from './chat_stub'
import { ENGINES, launch, REPO, startServer, USER_PASSWORD, type Engine, type Server } from './harness'
import { clip, shot } from './media'
import { makePdf } from './pdf'
import { api, folder, register, upload, type Account } from './photos_data'
import { gradientPng } from './png'
import { readTarGz, readZip } from './zip'

let server: Server
let url: string
const browsers = {} as Record<Engine, Browser>
let maya: Account
let ben: Account
let benId: string
const contexts: BrowserContext[] = []

/** The bytes of every file that is uploaded once and then compared with what a visitor saves. */
let files: Record<string, Buffer>

beforeAll(async () => {
  server = await startServer()
  url = server.url
  maya = await register(url, 'maya', USER_PASSWORD)
  ben = await register(url, 'ben', USER_PASSWORD)
  benId = await userId(ben)
  for (const engine of ENGINES) browsers[engine] = await launch(engine)
  files = {
    'harbor.png': gradientPng(640, 400),
    'sunset.png': gradientPng(400, 640),
    'menu.pdf': makePdf(['Dinner on Saturday']),
    'notes.md': Buffer.from('# Packing list\n\nTwo tents and a stove.\n'),
    'waves.webm': clip(server.dir, 'waves.webm', 'teal', 440),
    'waves.en.srt': Buffer.from('1\n00:00:01,000 --> 00:00:20,000\nWaves at the pier\n'),
    '行李清单.txt': Buffer.from('帐篷、炉子、雨衣\n'),
    'breakfast.txt': Buffer.from('eggs and toast\n'),
    '地图.txt': Buffer.from('向北走\n'),
  }
}, 120_000)
afterEach(async () => {
  for (const c of contexts.splice(0)) await c.close().catch(() => undefined)
})
afterAll(async () => {
  for (const b of Object.values(browsers)) await b.close()
  server?.stop()
})

/* ---- the data ---- */

async function userId(who: Account): Promise<string> {
  const r = await api(url, '/auth/me', { token: who.token })
  return ((await r.json()) as { data: { id: string } }).data.id
}

async function send(method: string, path: string, who: Account | null, body?: unknown): Promise<Response> {
  return api(url, path, { method, token: who?.token, ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) })
}

async function ok(method: string, path: string, who: Account, body?: unknown): Promise<void> {
  const r = await send(method, path, who, body)
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${await r.text()}`)
}

const trash = (id: string) => ok('DELETE', `/files/${id}`, maya)
const move = (id: string, target: string | null) => ok('POST', `/files/${id}/move`, maya, { target_parent_id: target })

const put = (name: string, bytes: Buffer, parent: string, who: Account = maya) => upload(url, who, name, bytes, 'application/octet-stream', parent)

interface ShareInfo {
  id: string
  token: string
}

async function share(fileId: string, options: { to?: string[]; expires?: string; by?: Account } = {}): Promise<ShareInfo> {
  const r = await send('POST', '/shares', options.by ?? maya, { file_id: fileId, expires_at: options.expires ?? null, recipient_ids: options.to ?? [] })
  if (r.status !== 201) throw new Error(`share: ${r.status} ${await r.text()}`)
  return ((await r.json()) as { data: ShareInfo }).data
}

let trips = 0
/**
 * `Family n/Weekend 旅行` (shared) with a subfolder, an empty folder, one file of every preview kind and a trashed file,
 * beside things of the same owner that are not shared.
 */
async function makeTrip() {
  const family = await folder(url, maya, `Family ${++trips}`)
  const root = await folder(url, maya, 'Weekend 旅行', family)
  const day = await folder(url, maya, 'Day 1', root)
  const empty = await folder(url, maya, 'Spare', root)
  const ids: Record<string, string> = {}
  for (const name of ['harbor.png', 'sunset.png', 'menu.pdf', 'notes.md', 'waves.webm', 'waves.en.srt', '行李清单.txt']) ids[name] = await put(name, files[name], root)
  for (const name of ['breakfast.txt', '地图.txt']) ids[name] = await put(name, files[name], day)
  const trashed = await put('old-plan.txt', Buffer.from('not any more'), root)
  await trash(trashed)
  const sibling = await put('diary.txt', Buffer.from('keep out'), family)
  return { family, root, day, empty, ids, trashed, sibling }
}

const ZIP_ALL = ['Day 1/breakfast.txt', 'Day 1/地图.txt', 'harbor.png', 'menu.pdf', 'notes.md', 'sunset.png', 'waves.en.srt', 'waves.webm', '行李清单.txt']
const ROOT_FOLDERS = ['Day 1', 'Spare']
const ROOT_FILES = ['harbor.png', 'menu.pdf', 'notes.md', 'sunset.png', 'waves.en.srt', 'waves.webm', '行李清单.txt']

/* ---- the two kinds of visitor ---- */

type Who = 'public link' | 'recipient'
const WHO: readonly Who[] = ['public link', 'recipient']

interface View {
  locale?: Locale
  engine?: Engine
  width?: number
  phone?: boolean
}

async function newPage(who: Who | 'owner', v: View = {}): Promise<Page> {
  const context = await browsers[v.engine ?? 'chromium'].newContext({
    locale: BROWSER_LANG[v.locale ?? 'en'],
    viewport: { width: v.width ?? (v.phone ? 390 : 1280), height: v.phone ? 780 : 860 },
    hasTouch: v.phone ?? false,
    acceptDownloads: true,
  })
  context.setDefaultTimeout(12_000)
  contexts.push(context)
  if (who !== 'public link') {
    const email = who === 'owner' ? maya.email : ben.email
    const login = await context.request.post(`${url}/api/v1/auth/login`, { data: { identifier: email, password: USER_PASSWORD } })
    expect(login.status()).toBe(200)
  }
  return context.newPage()
}

/** Shares `fileId` for this kind of visitor and says where it lives. */
async function invite(who: Who, fileId: string, expires?: string) {
  const info = await share(fileId, { to: who === 'recipient' ? [benId] : [], expires })
  const path = who === 'recipient' ? `/shared/with/${info.id}` : `/s/${info.token}`
  return { info, path }
}

const title = (page: Page) => page.getByRole('heading', { level: 1 })
const row = (page: Page, name: string) => page.locator(`.sf-name[title="${name}"]`)
const names = (page: Page) => page.locator('.sf-row .sf-name').evaluateAll((els) => els.map((el) => el.getAttribute('title')!))
const mainButton = (page: Page, locale: Locale = 'en') => page.locator('.sf-hero button', { hasText: new RegExp(`${t(locale, 'sf.download_all')}|${t(locale, 'sf.download_this')}`) })
const previewOf = (page: Page, name: string) => page.getByRole('dialog', { name: t('en', 'preview.label', { name }) })

async function saved(page: Page, click: () => Promise<unknown>): Promise<{ name: string; bytes: Buffer }> {
  const [download] = await Promise.all([page.waitForEvent('download'), click()])
  return { name: download.suggestedFilename(), bytes: readFileSync(await download.path()) }
}

type Format = 'zip' | 'tar.gz'
const FORMATS: readonly Format[] = ['zip', 'tar.gz']

/** A folder leaves as an archive: the dialog asks which kind first. */
async function choose(page: Page, format: Format, press: (target: Locator) => Promise<unknown> = (target) => target.click(), locale: Locale = 'en') {
  const dialog = page.getByRole('dialog', { name: t(locale, 'download.title') })
  await dialog.waitFor()
  await press(dialog.getByRole('radio').nth(FORMATS.indexOf(format)))
  await press(dialog.getByRole('button', { name: t(locale, 'download.action'), exact: true }))
}

/** On a phone a tile shows its "…" button once it is selected. */
async function openActions(page: Page, name: string, phone: boolean, locale: Locale = 'en') {
  if (phone) await page.getByRole('button', { name: t(locale, 'files.select_item', { name }), exact: true }).click()
  await page.getByRole('button', { name: t(locale, 'files.actions', { name }), exact: true }).click()
}

/** Every entry of the saved archive has exactly the bytes that were uploaded. */
function expectArchive(format: Format, bytes: Buffer, top: string, entries: string[]) {
  const zip = format === 'zip' ? readZip(bytes) : readTarGz(bytes)
  expect([...zip.keys()].sort()).toEqual(entries.map((e) => `${top}/${e}`).sort())
  for (const entry of entries) expect(zip.get(`${top}/${entry}`)!.equals(files[entry.split('/').at(-1)!] ?? Buffer.from(entry))).toBe(true)
}

const comeBack = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))

/* ---- 1. browse, preview, download ---- */

describe.each(ENGINES)('R-123: browsing a shared folder (%s)', (engine) => {
  test.each(WHO)('%s: into a subfolder and back, preview every kind, download one file, all, and a subfolder', async (who) => {
    const trip = await makeTrip()
    const { path } = await invite(who, trip.root)
    const page = await newPage(who, { engine })
    // Playwright's headless WebKit reports wrong coordinates for mouse input on this macOS (also on a blank page),
    // so there the click is sent to the element itself.
    const press = (target: Locator) => (engine === 'webkit' ? target.dispatchEvent('click') : target.click())
    await page.goto(url + path)
    await row(page, 'harbor.png').waitFor()
    if (who === 'public link') expect(await page.context().cookies()).toEqual([])
    expect(await title(page).innerText()).toBe('Weekend 旅行')
    const shown = await names(page)
    expect(shown.slice(0, 2)).toEqual(ROOT_FOLDERS)
    expect(shown.slice(2).sort()).toEqual([...ROOT_FILES].sort())
    expect(await page.locator('body').innerText()).not.toMatch(/Family|diary|old-plan/)

    // subfolder, browser Back, again, breadcrumb
    await press(row(page, 'Day 1'))
    await row(page, '地图.txt').waitFor()
    expect(page.url()).toBe(`${url}${path}/${trip.day}`)
    expect(await title(page).innerText()).toBe('Day 1')
    expect((await names(page)).sort()).toEqual(['breakfast.txt', '地图.txt'].sort())
    await page.goBack()
    await row(page, 'harbor.png').waitFor()
    expect(page.url()).toBe(url + path)
    await page.goForward()
    await row(page, '地图.txt').waitFor()
    const crumbs = page.getByRole('navigation', { name: t('en', 'files.breadcrumb') })
    expect(await crumbs.innerText()).not.toContain('Family')
    await press(crumbs.getByRole('link', { name: 'Weekend 旅行', exact: true }))
    await row(page, 'harbor.png').waitFor()
    expect(page.url()).toBe(url + path)

    // images: previous and next stay in this folder; Back closes
    await press(row(page, 'harbor.png'))
    const first = previewOf(page, 'harbor.png')
    await first.waitFor()
    await page.waitForFunction(() => (document.querySelector('dialog.pv img') as HTMLImageElement | null)?.naturalWidth === 640)
    expect(await page.getByRole('button', { name: t('en', 'share.action') }).count()).toBe(0)
    await press(page.getByRole('button', { name: t('en', 'preview.next'), exact: true }))
    await previewOf(page, 'sunset.png').waitFor()
    await page.waitForFunction(() => (document.querySelector('dialog.pv img') as HTMLImageElement | null)?.naturalWidth === 400)
    await press(page.getByRole('button', { name: t('en', 'preview.prev'), exact: true }))
    await first.waitFor()
    await page.goBack()
    await first.waitFor({ state: 'hidden' })
    expect(page.url()).toBe(url + path)

    // PDF, Markdown, video
    await press(row(page, 'menu.pdf'))
    await previewOf(page, 'menu.pdf').locator('canvas').first().waitFor()
    await page.keyboard.press('Escape')
    await press(row(page, 'notes.md'))
    await previewOf(page, 'notes.md').getByRole('heading', { name: 'Packing list' }).waitFor()
    await page.keyboard.press('Escape')
    await previewOf(page, 'notes.md').waitFor({ state: 'hidden' })
    await press(row(page, 'waves.webm'))
    await page.waitForFunction(() => {
      const v = document.querySelector('dialog.pv video') as HTMLVideoElement | null
      return !!v && v.readyState >= 1 && Math.abs(v.duration - 30) < 2 && v.videoWidth === 320
    })
    // the subtitle file beside it is offered and its text shows
    await press(page.locator(`dialog.pv button[aria-label="${t('en', 'pl.subs')}"]`))
    await press(page.locator('dialog.pv [role^="menuitem"]').filter({ hasText: /English/ }))
    await page.evaluate(() => ((document.querySelector('dialog.pv video') as HTMLVideoElement).currentTime = 3))
    await page.locator('.pl-cue').filter({ hasText: 'Waves at the pier' }).waitFor()
    await page.keyboard.press('Escape')
    await previewOf(page, 'waves.webm').waitFor({ state: 'hidden' })

    // one file, from its row
    const single = await saved(page, () => press(page.getByRole('button', { name: `${t('en', 'shared.download')}: 行李清单.txt` })))
    expect(single.name).toBe('行李清单.txt')
    expect(single.bytes.equals(files['行李清单.txt'])).toBe(true)

    // Download All, both formats: the folder without its trashed file
    for (const format of FORMATS) {
      await press(mainButton(page))
      const all = await saved(page, () => choose(page, format, press))
      expect(all.name).toBe(`Weekend 旅行.${format}`)
      expectArchive(format, all.bytes, 'Weekend 旅行', ZIP_ALL)
      await page.getByText(t('en', 'download.started', { format: t('en', format === 'zip' ? 'download.zip' : 'download.targz') })).waitFor()
    }

    // a subfolder from its row, without entering it
    await press(page.getByRole('button', { name: t('en', 'sf.download_folder_label', { name: 'Day 1' }) }))
    const fromRow = await saved(page, () => choose(page, 'tar.gz', press))
    expect(fromRow.name).toBe('Day 1.tar.gz')
    expectArchive('tar.gz', fromRow.bytes, 'Day 1', ['breakfast.txt', '地图.txt'])

    // Download This Folder
    await press(row(page, 'Day 1'))
    await row(page, '地图.txt').waitFor()
    expect((await mainButton(page).innerText()).trim()).toBe(t('en', 'sf.download_this'))
    for (const format of FORMATS) {
      await press(mainButton(page))
      const sub = await saved(page, () => choose(page, format, press))
      expect(sub.name).toBe(`Day 1.${format}`)
      expectArchive(format, sub.bytes, 'Day 1', ['breakfast.txt', '地图.txt'])
    }
  })
})

describe('R-123: what changes while the folder is open', () => {
  test.each(WHO)('%s: a file added later appears, a trashed one goes, and neither is left in the ZIP wrongly', async (who) => {
    const trip = await makeTrip()
    const { path } = await invite(who, trip.root)
    const page = await newPage(who)
    await page.goto(url + path)
    await row(page, 'harbor.png').waitFor()
    await put('late.txt', Buffer.from('late.txt'), trip.root)
    await comeBack(page)
    await row(page, 'late.txt').waitFor()
    await trash(trip.ids['harbor.png'])
    // opening what has just gone says so and reloads the list
    await row(page, 'harbor.png').click()
    await page.getByText(t('en', 'sf.item_gone')).waitFor()
    await row(page, 'harbor.png').waitFor({ state: 'detached' })
    expect(await page.locator('dialog.pv').count()).toBe(0)
    await mainButton(page).click()
    const all = await saved(page, () => choose(page, 'zip'))
    expectArchive('zip', all.bytes, 'Weekend 旅行', [...ZIP_ALL.filter((e) => e !== 'harbor.png'), 'late.txt'])
  })

  test.each(WHO)('%s: a subfolder moved out while it is open offers the way back; a folder moved in can be opened', async (who) => {
    const trip = await makeTrip()
    const { path } = await invite(who, trip.root)
    const page = await newPage(who)
    await page.goto(url + path)
    await row(page, 'Day 1').click()
    await row(page, '地图.txt').waitFor()
    await move(trip.day, trip.family)
    await page.getByRole('button', { name: `${t('en', 'shared.download')}: 地图.txt` }).click()
    await title(page).filter({ hasText: t('en', 'sf.folder_gone.title') }).waitFor()
    await page.getByRole('link', { name: t('en', 'sf.folder_gone.back', { name: 'Weekend 旅行' }) }).click()
    await row(page, 'harbor.png').waitFor()
    await row(page, 'Day 1').waitFor({ state: 'detached' }) // the list seen before shows first, then the fresh one

    const incoming = await folder(url, maya, 'Incoming', trip.family)
    await put('moved-in.txt', Buffer.from('moved-in.txt'), incoming)
    await move(incoming, trip.root)
    await comeBack(page)
    await row(page, 'Incoming').click()
    await row(page, 'moved-in.txt').waitFor()
  })

  test.each(WHO)('%s: the share is stopped: entering a folder, downloading and opening a preview all end on the ended page', async (who) => {
    const trip = await makeTrip()
    const actions: ((page: Page) => Promise<unknown>)[] = [(page) => row(page, 'Day 1').click(), (page) => mainButton(page).click().then(() => choose(page, 'zip')), (page) => row(page, 'harbor.png').click()]
    for (const act of actions) {
      const { info, path } = await invite(who, trip.root)
      const page = await newPage(who)
      await page.goto(url + path)
      await row(page, 'harbor.png').waitFor()
      let downloads = 0
      page.on('download', () => downloads++)
      // a recipient is told by an event at once; cut the stream so that the click is what finds out
      if (who === 'recipient') await page.context().route('**/api/v1/events**', (r) => r.abort())
      if (who === 'recipient') await page.reload().then(() => row(page, 'harbor.png').waitFor())
      await ok('DELETE', `/shares/${info.id}`, maya)
      await act(page)
      await title(page).filter({ hasText: t('en', who === 'recipient' ? 'sf.ended.title' : 'public.gone.title') }).waitFor()
      expect(await page.locator('dialog.pv').count()).toBe(0)
      expect(await page.locator('.sf-row').count()).toBe(0)
      expect(downloads).toBe(0)
    }
  })

  test('recipient: stopping the share ends the open page by itself', async () => {
    const trip = await makeTrip()
    const { info, path } = await invite('recipient', trip.root)
    const page = await newPage('recipient')
    const stream = page.waitForResponse((r) => r.url().includes('/api/v1/events'))
    await page.goto(url + path)
    await row(page, 'harbor.png').waitFor()
    await stream
    await ok('DELETE', `/shares/${info.id}`, maya)
    await title(page).filter({ hasText: t('en', 'sf.ended.title') }).waitFor()
  })

  test.each(WHO)('%s: the share expires while the folder is open', async (who) => {
    const trip = await makeTrip()
    const until = Date.now() + 4000
    const { path } = await invite(who, trip.root, new Date(until).toISOString())
    const page = await newPage(who)
    await page.goto(url + path)
    await row(page, 'Day 1').waitFor()
    await Bun.sleep(until - Date.now() + 200)
    await row(page, 'Day 1').click()
    await title(page).filter({ hasText: t('en', who === 'recipient' ? 'sf.ended.title' : 'public.gone.title') }).waitFor()
    expect(await page.locator('.sf-row').count()).toBe(0)
  })

  test.each(WHO)('%s: an empty folder says so and cannot be downloaded', async (who) => {
    const trip = await makeTrip()
    const { path } = await invite(who, trip.root)
    const page = await newPage(who)
    await page.goto(url + path)
    await row(page, 'Spare').click()
    await page.getByText(t('en', 'sf.empty.title')).waitFor()
    await page.getByText(t('en', 'sf.count.none')).waitFor()
    expect(await mainButton(page).isDisabled()).toBe(true)
  })
})

/* ---- the gallery strip on a public link ---- */

describe.each([false, true])('R-123: the gallery strip on a public link (phone %p)', (phone) => {
  async function gallery(expires?: string) {
    const trip = await makeTrip()
    await put('zz-cliff.png', files['harbor.png'], trip.root)
    const inDay = [await put('day-a.png', files['harbor.png'], trip.day), await put('day-b.png', files['sunset.png'], trip.day)]
    await put('outside.png', files['harbor.png'], trip.family)
    await trash(await put('binned.png', files['harbor.png'], trip.root))
    const { info, path } = await invite('public link', trip.root, expires)
    const page = await newPage('public link', { phone })
    const asked: { path: string; status: number }[] = []
    page.on('response', (r) => asked.push({ path: new URL(r.url()).pathname, status: r.status() }))
    await page.goto(url + path)
    await row(page, 'harbor.png').click()
    await previewOf(page, 'harbor.png').waitFor()
    return { trip, inDay, info, page, asked, path }
  }
  const strip = (page: Page) => page.getByRole('list', { name: t('en', 'preview.strip') })
  const items = (page: Page) => strip(page).getByRole('button').evaluateAll((els) => els.map((el) => [el.getAttribute('aria-label')!, el.getAttribute('aria-current') === 'true'] as const))
  const loaded = (page: Page, count: number) => page.waitForFunction((n) => [...document.querySelectorAll<HTMLImageElement>('.pv-strip img')].filter((i) => i.naturalWidth > 0).length === n, count)

  test('holds only the pictures of the folder shown, by the link’s token; a click jumps', async () => {
    const { info, inDay, page, asked } = await gallery()
    expect(await items(page)).toEqual([['harbor.png', true], ['sunset.png', false], ['zz-cliff.png', false]])
    await loaded(page, 3)
    await shot(page, `strip-public-${phone ? 'phone' : 'desktop'}`, 'r125')
    await strip(page).getByRole('button', { name: 'zz-cliff.png' }).click()
    await previewOf(page, 'zz-cliff.png').waitFor()
    expect(await items(page)).toEqual([['harbor.png', false], ['sunset.png', false], ['zz-cliff.png', true]])
    await page.keyboard.press('Escape')
    await row(page, 'Day 1').click()
    await row(page, 'day-a.png').click()
    await loaded(page, 2)
    expect(await items(page)).toEqual([['day-a.png', true], ['day-b.png', false]])

    const pictures = asked.filter((r) => r.path.endsWith('/thumbnail'))
    expect(pictures.length).toBeGreaterThanOrEqual(5)
    expect(pictures.filter((r) => !r.path.startsWith(`/api/v1/public/shares/${info.token}/files/`) || r.status !== 200)).toEqual([])
    expect(asked.filter((r) => r.path.startsWith('/api/v1/files/'))).toEqual([])
    expect(await page.context().cookies()).toEqual([])
    expect(inDay.every((id) => pictures.some((r) => r.path.includes(id)))).toBe(true)
  })

  test.each(['stopped', 'expired'] as const)('a link that %s: the next picture is refused and the page says so', async (how) => {
    const until = Date.now() + 5000
    const { trip, info, page } = await gallery(how === 'expired' ? new Date(until).toISOString() : undefined)
    await loaded(page, 3)
    const small = `/public/shares/${info.token}/files/${trip.ids['sunset.png']}/thumbnail?size=64`
    expect((await send('GET', small, null)).status).toBe(200)
    if (how === 'stopped') await ok('DELETE', `/shares/${info.id}`, maya)
    else await Bun.sleep(until - Date.now() + 200)
    expect((await send('GET', small, null)).status).toBe(how === 'stopped' ? 404 : 410)
    await strip(page).getByRole('button', { name: 'sunset.png' }).click()
    await title(page).filter({ hasText: t('en', 'public.gone.title') }).waitFor()
    expect(await page.locator('dialog.pv').count()).toBe(0)
  })
})

/* ---- 2. the owner's side and the unread dot ---- */

describe('R-123: the owner and the lists', () => {
  test.each([false, true])('Share dialog: a folder has the note, a file has none, neither has an Allow downloads switch (phone %p)', async (phone) => {
    const trip = await makeTrip()
    const page = await newPage('owner', { phone })
    for (const [name, note] of [['Weekend 旅行', 1], ['diary.txt', 0]] as const) {
      await page.goto(`${url}/files/${trip.family}`) // on a phone the first item would stay selected
      await openActions(page, name, phone)
      await page.getByRole('menuitem', { name: t('en', 'share.action') }).click()
      const dialog = page.getByRole('dialog', { name: t('en', 'share.dialog.title', { name }) })
      await dialog.getByRole('radiogroup').waitFor()
      expect(await dialog.getByText(t('en', 'share.folder_note')).count()).toBe(note)
      expect(await dialog.getByRole('switch').count()).toBe(0)
      expect(await dialog.innerText()).not.toMatch(/Allow downloads|View only/)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
      await dialog.getByRole('button', { name: t('en', 'share.create_link'), exact: true }).click()
      expect(await dialog.getByRole('textbox').inputValue()).toMatch(/\/s\/[\w-]+$/)
      await dialog.getByRole('button', { name: t('en', 'share.done'), exact: true }).click()
      await dialog.waitFor({ state: 'hidden' })
    }
    await page.goto(`${url}/shared`)
    await page.getByRole('button', { name: `${t('en', 'shared.stop')}: diary.txt` }).first().waitFor()
    expect(await page.locator('#shared-panel').innerText()).not.toMatch(/Downloads on|Downloads off|View only/i)
  })

  test('Shared with You: the dot clears once the folder was opened, by row and by address', async () => {
    for (const byRow of [true, false]) {
      const home = await folder(url, maya, `Dot ${byRow}`)
      await put('x.txt', Buffer.from('x'), home)
      const info = await share(home, { to: [benId] })
      const page = await newPage('recipient')
      await page.goto(`${url}/shared?tab=with`)
      const line = page.getByRole('listitem').or(page.getByRole('option')).filter({ hasText: `Dot ${byRow}` })
      await line.locator('.dot').waitFor()
      if (byRow) await line.getByRole('link', { name: `Dot ${byRow}` }).click()
      else await page.goto(`${url}/shared/with/${info.id}`)
      await row(page, 'x.txt').waitFor()
      await page.goto(`${url}/shared?tab=with`)
      await line.waitFor()
      await line.locator('.dot').waitFor({ state: 'detached' })
    }
  })
})

/* ---- 3. a busy box ---- */

/** A client that asks for an archive, reads the first bytes and then stops reading. */
function hold(path: string): Promise<Socket> {
  const { hostname, port } = new URL(url)
  return new Promise((done, fail) => {
    const socket = connect(Number(port), hostname, () => socket.write(`GET /api/v1${path} HTTP/1.1\r\nHost: ${hostname}\r\n\r\n`))
    socket.once('data', (data) => {
      socket.pause()
      if (data.toString('latin1').startsWith('HTTP/1.1 200')) done(socket)
      else fail(new Error(data.toString('latin1').split('\r\n')[0]))
    })
    socket.on('error', fail)
  })
}

const head = async (path: string) => (await send('HEAD', path, null)).status

async function until(what: () => Promise<boolean>, ms = 10_000) {
  const end = Date.now() + ms
  while (!(await what())) {
    if (Date.now() > end) throw new Error('timed out')
    await Bun.sleep(100)
  }
}

describe('R-123: two archives at a time for public links', () => {
  test('the third visitor sees the notice; recipients and single files are not affected; after the two leave it works', async () => {
    const big = await folder(url, maya, 'Big')
    const bytes = Buffer.alloc(24 * 1024 * 1024)
    for (let i = 0; i < bytes.length; i += 65536) crypto.getRandomValues(bytes.subarray(i, i + 65536))
    const small = await put('small.txt', Buffer.from('small'), big)
    await put('noise.bin', bytes, big)
    const link = await share(big)
    const direct = await share(big, { to: [benId] })
    const zip = `/public/shares/${link.token}/download`

    const page = await newPage('public link')
    await page.goto(`${url}/s/${link.token}`)
    await row(page, 'small.txt').waitFor()
    let downloads = 0
    page.on('download', () => downloads++)

    const held = [await hold(zip), await hold(zip)]
    try {
      const refused = await send('GET', zip, null)
      expect(refused.status).toBe(429)
      expect(((await refused.json()) as { error: { code: string } }).error.code).toBe('ARCHIVE_BUSY')
      expect(refused.headers.get('retry-after')).toBeTruthy()

      await mainButton(page).click()
      await choose(page, 'tar.gz')
      const notice = page.getByRole('alert')
      await notice.filter({ hasText: t('en', 'error.ARCHIVE_BUSY') }).waitFor()
      expect(await mainButton(page).isDisabled()).toBe(false)
      expect(downloads).toBe(0)
      expect(page.url()).toBe(`${url}/s/${link.token}`)

      const single = await saved(page, () => page.getByRole('button', { name: `${t('en', 'shared.download')}: small.txt` }).click())
      expect(single.bytes.toString()).toBe('small')
      expect((await send('GET', `/shares/received/${direct.id}/files/${small}/download`, ben)).status).toBe(200)
      const received = await send('GET', `/shares/received/${direct.id}/files/${big}/download`, ben)
      expect(received.status).toBe(200)
      expect(readZip(Buffer.from(await received.arrayBuffer())).get('Big/noise.bin')!.equals(bytes)).toBe(true)
      expect((await send('GET', '/files', maya)).status).toBe(200)
    } finally {
      for (const socket of held) socket.destroy()
    }
    await until(async () => (await head(zip)) === 200)
    await mainButton(page).click()
    const all = await saved(page, () => choose(page, 'zip'))
    expect(readZip(all.bytes).get('Big/noise.bin')!.equals(bytes)).toBe(true)
    expect(await page.getByRole('alert').count()).toBe(0)
    await ok('DELETE', `/shares/${link.id}`, maya)
    await ok('DELETE', `/shares/${direct.id}`, maya)
    await trash(big)
  })
})

/* ---- 4. large folders and narrow screens ---- */

describe('R-123: 1,200 items and narrow phones', () => {
  const LONG = 'An-extremely-long-folder-name-without-any-space-to-break-at-1234567890-abcdefghij'
  let many: string
  let inner: string
  let narrow: string

  beforeAll(async () => {
    many = await folder(url, maya, 'Archive')
    const queue = Array.from({ length: 1160 }, (_, i) => `scan-${String(i + 1).padStart(4, '0')}.txt`)
    await Promise.all(Array.from({ length: 8 }, async () => {
      for (let name = queue.pop(); name; name = queue.pop()) await put(name, Buffer.from('1'), many)
    }))
    for (let i = 1; i <= 40; i++) await folder(url, maya, `box ${String(i).padStart(2, '0')}`, many)
    narrow = await folder(url, maya, LONG)
    inner = await folder(url, maya, `${LONG}-inner`, narrow)
    await put(`${LONG}.txt`, Buffer.from('long'), inner)
    await put('照片与很长很长很长很长很长很长很长很长很长很长的名字.txt', Buffer.from('long'), narrow)
  }, 180_000)

  test.each(WHO)('%s: all 1,200 are reachable, few rows are in the page, and Download All holds the 1,160 files', async (who) => {
    const { path } = await invite(who, many)
    const page = await newPage(who)
    await page.goto(url + path)
    await row(page, 'box 01').waitFor()
    await page.getByText('1,160 files').waitFor()
    expect(await page.locator('.sf-row').count()).toBeLessThan(80)
    await row(page, 'box 01').focus()
    await page.keyboard.press('End')
    await row(page, 'scan-1160.txt').waitFor()
    expect(await page.locator('[aria-setsize="1200"]').count()).toBeGreaterThan(0)
    await page.keyboard.press('Home')
    await row(page, 'box 01').waitFor()
    await mainButton(page).click()
    const all = await saved(page, () => choose(page, 'zip'))
    expect(readZip(all.bytes).size).toBe(1160)
  })

  const widths = [320, 390]
  const locales: Locale[] = ['en', 'zh-Hans', 'zh-Hant']
  const sideways = (page: Page) =>
    page.evaluate(() => {
      const wide = [...document.querySelectorAll<HTMLElement>('html, body, .scroller, .lpage, .lbody, dialog[open], dialog[open] *')].filter(
        (el) => el.scrollWidth > el.clientWidth + 1 && ['auto', 'scroll'].includes(getComputedStyle(el).overflowX),
      )
      return { page: document.documentElement.scrollWidth - innerWidth, inside: wide.map((el) => el.className || el.tagName) }
    })
  const fits = { page: 0, inside: [] }

  test.each(locales)('%s: no sideways scroll at 320 and 390 px (link, recipient, subfolder, empty list, Share dialog)', async (locale) => {
    const link = await invite('public link', narrow)
    const direct = await invite('recipient', narrow)
    for (const width of widths) {
      for (const [who, path] of [['public link', link.path], ['recipient', direct.path]] as const) {
        const page = await newPage(who, { locale, width, phone: true })
        await page.goto(url + path)
        await row(page, `${LONG}-inner`).waitFor()
        expect((await mainButton(page, locale).innerText()).trim()).toBe(t(locale, 'sf.download_all'))
        expect(await sideways(page)).toEqual(fits)
        await row(page, `${LONG}-inner`).click()
        await row(page, `${LONG}.txt`).waitFor()
        expect(await sideways(page)).toEqual(fits)
      }
      const owner = await newPage('owner', { locale, width, phone: true })
      await owner.goto(`${url}/files`)
      await openActions(owner, LONG, true, locale)
      await owner.getByRole('menuitem', { name: t(locale, 'share.action') }).click()
      await owner.getByRole('dialog').getByText(t(locale, 'share.folder_note')).waitFor()
      expect(await sideways(owner)).toEqual(fits)
    }
  })
})

/* ---- 5. Shared with You: several at once ---- */

describe('R-123: Shared with You, a folder and a file selected together', () => {
  async function pair(label: string) {
    const dir = await folder(url, maya, `${label} folder`)
    await put('breakfast.txt', files['breakfast.txt'], dir)
    const file = await upload(url, maya, `${label} file.txt`, files['地图.txt'], 'text/plain')
    await share(dir, { to: [benId] })
    await share(file, { to: [benId] })
  }

  async function select(page: Page, label: string) {
    await page.goto(`${url}/shared?tab=with`)
    for (const name of [`${label} folder`, `${label} file.txt`]) {
      await page.locator('[role="option"]').filter({ hasText: name }).click({ modifiers: ['ControlOrMeta'], position: { x: 8, y: 8 } })
    }
    await page.getByText(/^2 selected/).waitFor()
  }

  test('one by one (no folder picker): the folder arrives as its own ZIP next to the file', async () => {
    await pair('Pick')
    const page = await newPage('recipient')
    await page.addInitScript(() => delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker)
    await select(page, 'Pick')
    const got: Download[] = []
    page.on('download', (d) => got.push(d))
    await page.locator('.bar.sel').getByRole('button', { name: t('en', 'shared.download') }).click()
    await choose(page, 'zip')
    await until(async () => got.length === 2)
    const byName = new Map(await Promise.all(got.map(async (d) => [d.suggestedFilename(), readFileSync(await d.path())] as const)))
    expect([...byName.keys()].sort()).toEqual(['Pick file.txt', 'Pick folder.zip'])
    expect(byName.get('Pick file.txt')!.equals(files['地图.txt'])).toBe(true)
    expectArchive('zip', byName.get('Pick folder.zip')!, 'Pick folder', ['breakfast.txt'])
  })

  test('into a chosen folder (Chrome): both are written with the right bytes', async () => {
    await pair('Disk')
    const page = await newPage('recipient')
    await page.addInitScript(() => {
      // a real directory handle (the origin's private folder) instead of the system dialog
      ;(window as unknown as { showDirectoryPicker: () => Promise<unknown> }).showDirectoryPicker = () => navigator.storage.getDirectory()
    })
    await select(page, 'Disk')
    await page.locator('.bar.sel').getByRole('button', { name: t('en', 'shared.download') }).click()
    await choose(page, 'zip')
    await page.getByRole('button', { name: t('en', 'download.pick.go') }).click()
    await page.getByText(/Saved 2 files/).waitFor()
    const written = await page.evaluate(async () => {
      const root = await navigator.storage.getDirectory()
      const out: Record<string, number[]> = {}
      for (const name of ['Disk folder.zip', 'Disk file.txt']) out[name] = [...new Uint8Array(await (await (await root.getFileHandle(name)).getFile()).arrayBuffer())]
      return out
    })
    expect(Buffer.from(written['Disk file.txt']).equals(files['地图.txt'])).toBe(true)
    expectArchive('zip', Buffer.from(written['Disk folder.zip']), 'Disk folder', ['breakfast.txt'])
  })
})

describe('R-123: Shared with You, several folders selected together', () => {
  test.each([false, true])('the format is asked once and every folder arrives in it (phone %p)', async (phone) => {
    const who = await register(url, `trio${phone ? 'phone' : 'desk'}`, USER_PASSWORD)
    const id = await userId(who)
    const names = ['a', 'b', 'c'].map((letter) => `Trio ${phone} ${letter}`)
    for (const name of names) {
      const dir = await folder(url, maya, name)
      await put('breakfast.txt', files['breakfast.txt'], dir)
      await share(dir, { to: [id] })
    }
    const context = await browsers.chromium.newContext({ locale: 'en-US', viewport: { width: phone ? 390 : 1280, height: 800 }, hasTouch: phone, acceptDownloads: true })
    context.setDefaultTimeout(12_000)
    contexts.push(context)
    expect((await context.request.post(`${url}/api/v1/auth/login`, { data: { identifier: who.email, password: USER_PASSWORD } })).status()).toBe(200)
    const page = await context.newPage()
    await page.addInitScript(() => delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker)
    await page.goto(`${url}/shared?tab=with`)
    await page.locator('[role="option"]').nth(2).waitFor()
    await page.keyboard.press('ControlOrMeta+a')
    await page.getByText(/^3 selected/).waitFor()
    const got: Download[] = []
    page.on('download', (d) => got.push(d))
    await page.locator('.bar.sel').getByRole('button', { name: t('en', 'shared.download') }).click()
    await choose(page, 'tar.gz')
    await until(async () => got.length === 3)
    await Bun.sleep(1000) // nothing asks a second time
    expect(await page.locator('input[name="download-format"]').count()).toBe(0)
    expect(got.map((d) => d.suggestedFilename()).sort()).toEqual(names.map((n) => `${n}.tar.gz`))
    for (const download of got) expectArchive('tar.gz', readFileSync(await download.path()), download.suggestedFilename().replace('.tar.gz', ''), ['breakfast.txt'])
  })
})

describe('R-123: Shared with You, several at once with something that cannot be downloaded', () => {
  let guests = 0
  /** A recipient who has only what one test shares, so that Select All picks exactly that. */
  async function guest(v: View & { width?: number }) {
    const who = await register(url, `guest${++guests}`, USER_PASSWORD)
    const context = await browsers[v.engine ?? 'chromium'].newContext({
      locale: BROWSER_LANG[v.locale ?? 'en'],
      viewport: { width: v.width ?? (v.phone ? 390 : 1280), height: v.phone ? 780 : 860 },
      hasTouch: v.phone ?? false,
      acceptDownloads: true,
    })
    context.setDefaultTimeout(12_000)
    contexts.push(context)
    expect((await context.request.post(`${url}/api/v1/auth/login`, { data: { identifier: who.email, password: USER_PASSWORD } })).status()).toBe(200)
    const page = await context.newPage()
    await page.addInitScript(() => delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker)
    // Without the event stream the list on screen stays as it was read: asking is what finds out.
    await context.route('**/api/v1/events**', (r) => r.abort())
    return { id: await userId(who), page }
  }

  const kept = (label: string) => `${label} kept.txt`
  async function give(to: string, label: string) {
    const empty = await folder(url, maya, `${label} empty`)
    const gone = await upload(url, maya, `${label} gone.txt`, Buffer.from('gone'), 'text/plain')
    const stays = await upload(url, maya, kept(label), files['地图.txt'], 'text/plain')
    return { empty, gone, stays, share: (id: string) => share(id, { to: [to] }) }
  }

  /** Selects everything, presses Download and waits for what that leads to. */
  async function downloadAll(page: Page, engine: Engine, locale: Locale = 'en') {
    await page.locator('[role="option"]').first().waitFor()
    await page.keyboard.press('ControlOrMeta+a')
    const button = page.locator('.bar.sel').getByRole('button', { name: t(locale, 'shared.download') })
    // headless WebKit misplaces mouse input on this macOS (see above)
    await (engine === 'webkit' ? button.dispatchEvent('click') : button.click())
  }

  const CASES = [
    ['empty folder', 'sf.count.none'],
    ['trashed file', 'sf.ended.title'],
  ] as const

  describe.each(ENGINES)('%s', (engine) => {
    test.each([false, true])('the file is saved, the rest is named and never requested (phone %p)', async (phone) => {
      for (const [what, reason] of CASES) {
        const label = `${engine} ${phone} ${what}`
        const { id, page } = await guest({ engine, phone })
        const data = await give(id, label)
        await data.share(data.stays)
        const refused = what === 'empty folder' ? { id: data.empty, name: `${label} empty` } : { id: data.gone, name: `${label} gone.txt` }
        await data.share(refused.id)
        await page.goto(`${url}/shared?tab=with`)
        await page.getByText(kept(label)).waitFor()
        await page.getByText(refused.name).waitFor()
        if (what === 'trashed file') await trash(refused.id)
        const got: Download[] = []
        page.on('download', (d) => got.push(d))
        const asked: string[] = []
        page.on('request', (r) => r.method() === 'GET' && r.url().includes(`/files/${refused.id}/download`) && asked.push(r.url()))

        await downloadAll(page, engine)
        const line = t('en', 'shared.skipped_item', { name: refused.name, reason: t('en', reason) })
        await page.getByRole('alert').getByText(line).waitFor()
        await until(async () => got.length >= 1)
        await Bun.sleep(1500) // longer than the pause between two downloads: nothing else is coming
        expect(got.map((d) => d.suggestedFilename())).toEqual([kept(label)])
        expect(readFileSync(await got[0].path()).equals(files['地图.txt'])).toBe(true)
        expect(asked).toEqual([])
        expect(await page.getByRole('dialog').locator('.sep-name').allInnerTexts()).toEqual([kept(label)])
        // what is gone leaves the list; an empty folder is still there
        if (what === 'trashed file') await page.getByRole('option').filter({ hasText: refused.name }).waitFor({ state: 'detached' })
        else expect(await page.getByRole('option').filter({ hasText: refused.name }).count()).toBe(1)
      }
    })

    test('nothing passes: nothing starts', async () => {
      const { id, page } = await guest({ engine })
      const data = await give(id, `${engine} none`)
      await data.share(data.empty)
      await data.share(data.gone)
      await page.goto(`${url}/shared?tab=with`)
      await page.getByText(`${engine} none gone.txt`).waitFor()
      await trash(data.gone)
      let downloads = 0
      page.on('download', () => downloads++)
      await downloadAll(page, engine)
      await page.getByRole('alert').getByRole('listitem').nth(1).waitFor()
      await Bun.sleep(1000)
      expect(downloads).toBe(0)
      expect(await page.getByRole('dialog').count()).toBe(0)
    })
  })

  test('into a chosen folder (Chrome): only the file is offered and written, no failed row', async () => {
    const { id, page } = await guest({})
    await page.addInitScript(() => {
      ;(window as unknown as { showDirectoryPicker: () => Promise<unknown> }).showDirectoryPicker = () => navigator.storage.getDirectory()
    })
    const data = await give(id, 'Chosen')
    await data.share(data.empty)
    await data.share(data.stays)
    await page.goto(`${url}/shared?tab=with`)
    await downloadAll(page, 'chromium')
    await page.getByRole('button', { name: t('en', 'download.pick.go') }).click()
    await page.getByText(/Saved 1 file/).waitFor()
    expect(await page.getByText(t('en', 'download.reason.conn')).count()).toBe(0)
  })

  test.each([320, 390].flatMap((width) => (['en', 'zh-Hans', 'zh-Hant'] as const).map((locale) => [width, locale] as const)))(
    'the row shows the item count and size at %ipx (%s)',
    async (width, locale) => {
      const { id, page } = await guest({ width, phone: true, locale })
      const dir = await folder(url, maya, `Row folder ${width} ${locale}`)
      await put('a.txt', Buffer.from('a'), dir)
      const file = await upload(url, maya, `Row file ${width} ${locale}.txt`, Buffer.alloc(1_234_567, 1), 'text/plain')
      const soon = await upload(url, maya, `Row ending ${width} ${locale}.txt`, Buffer.alloc(987_654, 1), 'text/plain')
      await share(dir, { to: [id] })
      await share(file, { to: [id] })
      await share(soon, { to: [id], expires: new Date(Date.now() + 86_400_000).toISOString() })
      await page.goto(`${url}/shared?tab=with`)
      await page.locator('.rsize').nth(2).waitFor()
      // Each part is inside its row and not cut; the date gives way to the expiry chip.
      const cut = await page.locator('.rrow').evaluateAll((rows) =>
        rows.flatMap((row) =>
          [...row.querySelectorAll<HTMLElement>('.rsize, .rwhen, .chip')]
            .filter((part) => part.offsetParent !== null)
            .filter((part) => {
              const [a, b, text] = [part.getBoundingClientRect(), row.getBoundingClientRect(), row.querySelector('.rtext')!.getBoundingClientRect()]
              return !part.classList.contains('rwhen') && (part.scrollWidth > part.clientWidth + 1 || a.right > text.right + 1 || a.bottom > b.bottom || a.top < b.top)
            })
            .map((part) => part.textContent),
        ),
      )
      expect(cut).toEqual([])
      expect(await page.locator('.rsize').allInnerTexts()).toHaveLength(3)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
      mkdirSync(join(REPO, 'logs'), { recursive: true })
      await page.screenshot({ path: join(REPO, 'logs', `r123-row-${width}-${locale}.png`) })
    },
  )
})

/* ---- 6. getting out of the shared folder (what tests/api_http.rs does not already try) ---- */

/** A request whose path reaches the server exactly as written (fetch would tidy up `..`). */
function exact(path: string, token?: string): Promise<string> {
  const { hostname, port } = new URL(url)
  return new Promise((done, fail) => {
    const chunks: Buffer[] = []
    const socket = connect(Number(port), hostname, () => socket.write(`GET /api/v1${path} HTTP/1.1\r\nHost: ${hostname}\r\nConnection: close\r\n${token ? `Authorization: Bearer ${token}\r\n` : ''}\r\n`))
    socket.on('data', (data: Buffer) => chunks.push(data))
    socket.on('close', () => done(Buffer.concat(chunks).toString('latin1')))
    socket.on('error', fail)
  })
}

describe('R-123: nothing outside the shared folder', () => {
  test.each(WHO)('%s: encoded and dotted paths, another share of the same owner, another account', async (who) => {
    const trip = await makeTrip()
    const elsewhere = await makeTrip()
    const theirs = await upload(url, ben, 'ben-own.txt', Buffer.from('keep out'), 'text/plain')
    const { info } = await invite(who, trip.root)
    await invite(who, elsewhere.root)
    const base = who === 'recipient' ? `/shares/received/${info.id}` : `/public/shares/${info.token}`
    const token = who === 'recipient' ? ben.token : undefined
    const outside = [trip.sibling, trip.family, trip.trashed, elsewhere.root, elsewhere.ids['harbor.png'], theirs]
    const inside = trip.ids['harbor.png']
    const tries = [
      ...outside,
      ...[`..%2f`, `%2e%2e%2f`, `..%252f`, `../`, `${trip.day}/../../`, `${inside}%2f..%2f`, `${inside}%00`, '..%5c'].map((prefix) => prefix + trip.sibling),
    ]
    for (const id of tries) {
      const answer = await exact(`${base}/files/${id}/download`, token)
      expect(answer.slice(0, 12)).toBe('HTTP/1.1 404')
      expect(answer).not.toContain('keep out')
    }
    for (const id of outside) expect((await exact(`${base}/files?parent_id=${id}`, token)).slice(0, 12)).toBe('HTTP/1.1 404')
    // one parameter only: a second one cannot smuggle a folder past the check
    expect((await exact(`${base}/files?parent_id=${trip.day}&parent_id=${trip.family}`, token)).slice(0, 12)).toBe('HTTP/1.1 400')
    // an id that exists and one that does not are answered alike
    const body = (answer: string) => answer.slice(answer.indexOf('\r\n\r\n'))
    expect(body(await exact(`${base}/files/${trip.sibling}/download`, token))).toBe(body(await exact(`${base}/files/00000000-0000-0000-0000-000000000000/download`, token)))
  })

  test('trashing a folder above the shared one closes the share to both', async () => {
    const trip = await makeTrip()
    const link = (await invite('public link', trip.root)).info
    const direct = (await invite('recipient', trip.root)).info
    await trash(trip.family)
    for (const [path, who] of [[`/public/shares/${link.token}`, null], [`/shares/received/${direct.id}`, ben]] as const) {
      expect((await send('GET', `${path}/files`, who)).status).toBe(404)
      expect((await send('GET', `${path}/files/${trip.ids['harbor.png']}/download`, who)).status).toBe(404)
    }
  })

  test.each(WHO)('%s: a folder or file from outside put into the address shows nothing of it', async (who) => {
    const trip = await makeTrip()
    const { path } = await invite(who, trip.root)
    const page = await newPage(who)
    await page.goto(`${url}${path}/${trip.family}`)
    await title(page).filter({ hasText: t('en', 'sf.folder_gone.title') }).waitFor()
    expect(await page.locator('body').innerText()).not.toMatch(/Family|diary/)
    await page.goto(`${url}${path}?preview=${trip.sibling}`)
    await row(page, 'harbor.png').waitFor()
    expect(await page.locator('dialog.pv').count()).toBe(0)
    expect(await page.locator('body').innerText()).not.toMatch(/Family|diary/)
  })

  test('cancelled public archives give their slots back, and the box keeps answering during a burst', async () => {
    const trip = await makeTrip()
    const link = (await invite('public link', trip.root)).info
    const zip = `/public/shares/${link.token}/download`
    for (let round = 0; round < 20; round++) {
      const stop = new AbortController()
      const asked = [0, 1, 2].map(() => fetch(`${url}/api/v1${zip}`, { signal: stop.signal }).then((r) => r.arrayBuffer()).catch(() => undefined))
      setTimeout(() => stop.abort(), round)
      await Promise.all(asked)
    }
    const burst = await Promise.all(Array.from({ length: 60 }, async (_, i) => {
      const r = i % 2 ? await send('GET', zip, null) : await send('GET', `/public/shares/${link.token}/files`, null)
      await r.arrayBuffer()
      return r.status
    }))
    expect(burst.filter((s) => s !== 200 && s !== 429)).toEqual([])
    expect((await send('GET', '/files', maya)).status).toBe(200)
    await until(async () => (await head(zip)) === 200)
    const both = [await hold(zip).catch(() => null), await hold(zip).catch(() => null)]
    for (const socket of both) socket?.destroy()
    expect(both.every(Boolean)).toBe(true)
  })
})
