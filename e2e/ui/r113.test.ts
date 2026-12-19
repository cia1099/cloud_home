// R-113 in real browsers (Chromium and WebKit, desktop and a 390x844 phone): a selection of files below 1 GB in total
// (at most 10 files) downloads as separate files; a folder, 1 GB or more, or 11 files go through the archive dialog.
// The file sizes of the "big" folders are faked in the folder listing the page receives (the bytes on disk stay a few
// bytes), so the 1 GiB rule is tested at its exact edge without writing a gigabyte.
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import type { Browser, BrowserContext, Download, Locator, Page } from 'playwright-core'
import { translate } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { ENGINES, launch, startServer, USER_PASSWORD, type Engine, type Server } from './harness'
import { shot } from './media'
import { api, folder, register, upload, type Account } from './photos_data'

const t = (key: MessageKey, params?: Record<string, string | number>) => translate('en', key, params)
const GIB = 1024 ** 3

let server: Server
let alice: Account
const folders = new Map<string, string>()
const fakeSizes = new Map<string, number[]>()
const browsers = new Map<Engine, Browser>()
const contexts: BrowserContext[] = []

async function filesIn(name: string, files: { name: string; text: string }[]): Promise<void> {
  const id = await folder(server.url, alice, name)
  folders.set(name, id)
  for (const file of files) await upload(server.url, alice, file.name, Buffer.from(file.text), 'text/plain', id)
}

beforeAll(async () => {
  server = await startServer()
  alice = await register(server.url, 'r113', USER_PASSWORD)
  await filesIn('Pair', [
    { name: 'a1.txt', text: 'first file' },
    { name: 'a2.txt', text: 'second file' },
  ])
  await filesIn(
    'Eleven',
    Array.from({ length: 11 }, (_, i) => ({ name: `f${String(i + 1).padStart(2, '0')}.txt`, text: `file ${i + 1}` })),
  )
  await filesIn(
    'Ten',
    Array.from({ length: 10 }, (_, i) => ({ name: `g${String(i + 1).padStart(2, '0')}.txt`, text: `file ${i + 1}` })),
  )
  await filesIn('Mixed', [{ name: 'c1.txt', text: 'a file next to a folder' }])
  await folder(server.url, alice, 'sub', folders.get('Mixed')!)
  await filesIn('AtLimit', [
    { name: 'd1.txt', text: 'half a gibibyte' },
    { name: 'd2.txt', text: 'the other half' },
  ])
  fakeSizes.set('AtLimit', [GIB / 2, GIB / 2]) // exactly 1 GiB: the limit is "below", so this is an archive
  await filesIn('JustBelow', [
    { name: 'e1.txt', text: 'almost half a gibibyte' },
    { name: 'e2.txt', text: 'the other almost half' },
  ])
  fakeSizes.set('JustBelow', [GIB / 2, GIB / 2 - 1]) // 1 GiB - 1 byte: still separate files
  for (const engine of ENGINES) browsers.set(engine, await launch(engine))
}, 120_000)

afterEach(async () => {
  for (const c of contexts.splice(0)) await c.close().catch(() => undefined)
})
afterAll(async () => {
  for (const b of browsers.values()) await b.close().catch(() => undefined)
  server?.stop()
})

interface Opened {
  page: Page
  downloads: string[]
  archiveRequests: string[]
}

/** A signed-in page on the folder; `fake` lists the sizes the folder listing should claim for its files, in name order. */
async function openFolder(engine: Engine, name: string, o: { phone?: boolean; scheme?: 'light' | 'dark' } = {}): Promise<Opened> {
  const ctx = await browsers.get(engine)!.newContext({
    locale: 'en-US',
    colorScheme: o.scheme ?? 'light',
    viewport: o.phone ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    hasTouch: o.phone ?? false,
    acceptDownloads: true,
  })
  ctx.setDefaultTimeout(15_000)
  contexts.push(ctx)
  expect((await ctx.request.post(`${server.url}/api/v1/auth/login`, { data: { identifier: alice.email, password: USER_PASSWORD } })).status()).toBe(200)
  const sizes = fakeSizes.get(name)
  if (sizes) {
    await ctx.route(`**/api/v1/files?parent_id=${folders.get(name)}`, async (route) => {
      const response = await route.fetch()
      const body = (await response.json()) as { data: { items: { name: string; size_bytes: number }[] } }
      body.data.items.sort((a, b) => a.name.localeCompare(b.name)).forEach((item, i) => (item.size_bytes = sizes[i]))
      await route.fulfill({ response, json: body })
    })
  }
  const page = await ctx.newPage()
  const downloads: string[] = []
  const archiveRequests: string[] = []
  page.on('download', (d: Download) => downloads.push(d.suggestedFilename()))
  page.on('request', (r) => r.method() === 'POST' && r.url().endsWith('/api/v1/files/download') && archiveRequests.push(r.postData() ?? ''))
  await page.goto(`${server.url}/files/${folders.get(name)}`)
  return { page, downloads, archiveRequests }
}

interface Mode {
  engine: Engine
  phone: boolean
}

/** A touch tap on the phone; a mouse click on desktop. Playwright's WebKit build on this host delivers mouse clicks at wrong coordinates (a click at 364,174 on a blank page arrives as -791,1279), so desktop WebKit gets the click event dispatched on the element instead. */
async function press(target: Locator, mode: Mode): Promise<void> {
  if (mode.phone) await target.tap()
  else if (mode.engine === 'webkit') await target.dispatchEvent('click')
  else await target.click()
}

async function pick(page: Page, names: string[], mode: Mode): Promise<void> {
  for (const name of names) await press(page.getByRole('button', { name: t('files.select_item', { name }) }), mode)
  await page.locator('.selbar').waitFor()
}

const downloadButton = (page: Page) => page.getByRole('button', { name: t('download.action'), exact: true })
const panel = (page: Page, n: number) => page.getByRole('dialog', { name: t('download.sep.title.other', { n }) })
const names = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${String(i + 1).padStart(2, '0')}.txt`)
/** Retries the check until it holds or the time is up (bun's expect has no poll). */
async function until<T>(read: () => T, holds: (value: T) => boolean, ms = 10_000): Promise<T> {
  const end = Date.now() + ms
  for (;;) {
    const value = read()
    if (holds(value) || Date.now() > end) return value
    await Bun.sleep(100)
  }
}
async function waitDownloads(opened: Opened, n: number): Promise<string[]> {
  expect(await until(() => opened.downloads.length, (c) => c >= n)).toBeGreaterThanOrEqual(n)
  await Bun.sleep(1500) // nothing more may arrive after the expected ones
  return [...opened.downloads].sort()
}

for (const engine of ENGINES) {
  for (const phone of [false, true]) {
    describe(`${engine}, ${phone ? 'phone 390x844' : 'desktop 1280x800'}`, () => {
      const mode: Mode = { engine, phone }
      test('2 small files: two separate downloads, no archive request, the list names both', async () => {
        const o = await openFolder(engine, 'Pair', { phone })
        await pick(o.page, ['a1.txt', 'a2.txt'], mode)
        await press(downloadButton(o.page), mode)
        expect(await waitDownloads(o, 2)).toEqual(['a1.txt', 'a2.txt'])
        expect(o.archiveRequests).toEqual([])
        await panel(o.page, 2).waitFor()
        for (const name of ['a1.txt', 'a2.txt']) await o.page.getByRole('button', { name: t('download.sep.again', { name }) }).waitFor()
        expect(await o.page.getByText(t('download.summary.other', { n: 2 })).count()).toBe(0)
      })

      test('10 files go one by one, 11 files open the archive dialog and start nothing', async () => {
        const ten = await openFolder(engine, 'Ten', { phone })
        await pick(ten.page, names('g', 10), mode)
        await press(downloadButton(ten.page), mode)
        expect(await waitDownloads(ten, 10)).toEqual(names('g', 10))
        expect(ten.archiveRequests).toEqual([])

        const eleven = await openFolder(engine, 'Eleven', { phone })
        await pick(eleven.page, names('f', 11), mode)
        await press(downloadButton(eleven.page), mode)
        await eleven.page.getByText(t('download.summary.other', { n: 11 })).waitFor()
        await Bun.sleep(1500)
        expect(eleven.downloads).toEqual([])
        expect(eleven.archiveRequests).toEqual([])
        expect(await panel(eleven.page, 11).count()).toBe(0)
      })

      test('a folder in the selection opens the archive dialog and starts nothing', async () => {
        const o = await openFolder(engine, 'Mixed', { phone })
        await pick(o.page, ['c1.txt', 'sub'], mode)
        await press(downloadButton(o.page), mode)
        await o.page.getByText(t('download.summary.other', { n: 2 })).waitFor()
        await Bun.sleep(1500)
        expect(o.downloads).toEqual([])
        expect(o.archiveRequests).toEqual([])
      })

      test('sizes totalling exactly 1 GiB open the archive dialog; 1 GiB minus a byte go one by one', async () => {
        const over = await openFolder(engine, 'AtLimit', { phone })
        await pick(over.page, ['d1.txt', 'd2.txt'], mode)
        await press(downloadButton(over.page), mode)
        await over.page.getByText(t('download.summary.other', { n: 2 })).waitFor()
        await Bun.sleep(1500)
        expect(over.downloads).toEqual([])
        expect(over.archiveRequests).toEqual([])

        const below = await openFolder(engine, 'JustBelow', { phone })
        await pick(below.page, ['e1.txt', 'e2.txt'], mode)
        await press(downloadButton(below.page), mode)
        expect(await waitDownloads(below, 2)).toEqual(['e1.txt', 'e2.txt'])
        expect(below.archiveRequests).toEqual([])
      })

      test('the list has one button per file, and each button starts exactly that file again', async () => {
        const o = await openFolder(engine, 'Pair', { phone })
        await pick(o.page, ['a1.txt', 'a2.txt'], mode)
        await press(downloadButton(o.page), mode)
        await panel(o.page, 2).waitFor()
        expect(await waitDownloads(o, 2)).toEqual(['a1.txt', 'a2.txt'])
        expect(await o.page.locator('.sep-list li').count()).toBe(2)
        for (const name of ['a2.txt', 'a1.txt']) {
          const before = o.downloads.length
          const again = o.page.getByRole('button', { name: t('download.sep.again', { name }) })
          await press(again, mode)
          expect(await until(() => o.downloads.length, (c) => c > before)).toBe(before + 1)
          expect(o.downloads.at(-1)).toBe(name)
          await Bun.sleep(1000) // the other file must not follow
          expect(o.downloads).toHaveLength(before + 1)
        }
      })
    })
  }
}

const WEBKIT_DESKTOP: Mode = { engine: 'webkit', phone: false }

describe('the archive path still delivers (WebKit saves through a blob)', () => {
  test('11 files: ZIP is requested once with all 11 ids and a file named after the folder arrives', async () => {
    const o = await openFolder('webkit', 'Eleven')
    await pick(o.page, names('f', 11), WEBKIT_DESKTOP)
    await press(downloadButton(o.page), WEBKIT_DESKTOP)
    await press(o.page.getByRole('dialog').getByRole('button', { name: t('download.action'), exact: true }), WEBKIT_DESKTOP)
    expect(await until(() => o.downloads.length, (c) => c >= 1, 15_000)).toBe(1)
    expect(o.downloads[0]).toMatch(/\.zip$/)
    expect(o.archiveRequests).toHaveLength(1)
    expect((JSON.parse(o.archiveRequests[0]) as { ids: string[]; format: string }).ids).toHaveLength(11)
  })
})

describe('screenshots of the separate-download list (Chromium)', () => {
  for (const phone of [false, true]) {
    for (const scheme of ['light', 'dark'] as const) {
      test(`${phone ? 'phone' : 'desktop'}, ${scheme}`, async () => {
        const o = await openFolder('chromium', 'Pair', { phone, scheme })
        const shotMode: Mode = { engine: 'chromium', phone }
        await pick(o.page, ['a1.txt', 'a2.txt'], shotMode)
        await press(downloadButton(o.page), shotMode)
        await panel(o.page, 2).waitFor()
        expect(await until(() => o.downloads.length, (c) => c >= 2)).toBe(2)
        await shot(o.page, `r113-separate-list-${phone ? 'phone' : 'desktop'}-${scheme}`, 'R-113')
      })
    }
  }
})
