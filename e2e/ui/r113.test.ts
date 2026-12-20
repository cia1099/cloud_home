// R-113 in real browsers (Chromium and WebKit, desktop and a 390x844 phone): files download one by one however many they
// are, up to the Settings limit (default 1 GB, inclusive); a folder in the selection or a total above the limit goes
// through the archive dialog. The file sizes of the "big" folders are faked in the folder listing the page receives (the
// bytes on disk stay a few bytes), so the limit is tested at its exact edge without writing a gigabyte. Desktop Chromium
// would open a native folder picker (showDirectoryPicker) for several files, which a test cannot answer, so it is removed
// there. The share sheet and the folder picker are stubbed in the page (a recording navigator.share, an in-memory folder
// handle) because a test cannot answer the native ones; the Settings limit is changed through the real Settings row.
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import type { Browser, BrowserContext, Download, Locator, Page } from 'playwright-core'
import { translate } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { ENGINES, launch, startServer, USER_PASSWORD, type Engine, type Server } from './harness'
import { shot } from './media'
import { gradientPng } from './png'
import { folder, register, upload, type Account } from './photos_data'

const t = (key: MessageKey, params?: Record<string, string | number>) => translate('en', key, params)
const GB = 1000 ** 3
const MB = 1000 ** 2
const PNG = gradientPng(48, 32)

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
  await filesIn('Mixed', [{ name: 'c1.txt', text: 'a file next to a folder' }])
  await folder(server.url, alice, 'sub', folders.get('Mixed')!)
  await filesIn('AtLimit', [
    { name: 'd1.txt', text: 'half a gigabyte' },
    { name: 'd2.txt', text: 'the other half' },
  ])
  fakeSizes.set('AtLimit', [GB / 2, GB / 2]) // exactly 1 GB: the limit is inclusive, so still separate files
  await filesIn('JustAbove', [
    { name: 'e1.txt', text: 'half a gigabyte' },
    { name: 'e2.txt', text: 'the other half and a byte' },
  ])
  fakeSizes.set('JustAbove', [GB / 2, GB / 2 + 1]) // 1 GB + 1 byte: an archive
  await filesIn('Midsize', [
    { name: 'm1.txt', text: 'one hundred and fifty megabytes' },
    { name: 'm2.txt', text: 'and another hundred and fifty' },
  ])
  fakeSizes.set('Midsize', [150 * MB, 150 * MB]) // 300 MB: separate files by default, an archive once the limit is 250 MB
  folders.set('Pics', await folder(server.url, alice, 'Pics'))
  for (const name of ['p1.png', 'p2.png']) await upload(server.url, alice, name, PNG, 'image/png', folders.get('Pics')!)
  folders.set('PicAndText', await folder(server.url, alice, 'PicAndText'))
  await upload(server.url, alice, 'q1.png', PNG, 'image/png', folders.get('PicAndText')!)
  await upload(server.url, alice, 'q2.txt', Buffer.from('a text file stops the share sheet'), 'text/plain', folders.get('PicAndText')!)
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
async function openFolder<A>(engine: Engine, name: string, o: { phone?: boolean; scheme?: 'light' | 'dark'; stub?: { script: (arg: A) => void; arg: A } } = {}): Promise<Opened> {
  const ctx = await browsers.get(engine)!.newContext({
    locale: 'en-US',
    colorScheme: o.scheme ?? 'light',
    viewport: o.phone ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    hasTouch: o.phone ?? false,
    acceptDownloads: true,
  })
  ctx.setDefaultTimeout(15_000)
  await ctx.addInitScript(() => Reflect.deleteProperty(window, 'showDirectoryPicker'))
  if (o.stub) await ctx.addInitScript(o.stub.script, o.stub.arg)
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

      test('11 files go one by one: the number of files never makes an archive', async () => {
        const eleven = await openFolder(engine, 'Eleven', { phone })
        await pick(eleven.page, names('f', 11), mode)
        await press(downloadButton(eleven.page), mode)
        expect(await waitDownloads(eleven, 11)).toEqual(names('f', 11))
        expect(eleven.archiveRequests).toEqual([])
        expect(await eleven.page.getByText(t('download.summary.other', { n: 11 })).count()).toBe(0)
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

      test('sizes totalling exactly 1 GB go one by one; 1 GB plus a byte open the archive dialog', async () => {
        const at = await openFolder(engine, 'AtLimit', { phone })
        await pick(at.page, ['d1.txt', 'd2.txt'], mode)
        await press(downloadButton(at.page), mode)
        expect(await waitDownloads(at, 2)).toEqual(['d1.txt', 'd2.txt'])
        expect(at.archiveRequests).toEqual([])

        const above = await openFolder(engine, 'JustAbove', { phone })
        await pick(above.page, ['e1.txt', 'e2.txt'], mode)
        await press(downloadButton(above.page), mode)
        await above.page.getByText(t('download.summary.other', { n: 2 })).waitFor()
        await Bun.sleep(1500)
        expect(above.downloads).toEqual([])
        expect(above.archiveRequests).toEqual([])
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
  test('a file and a folder: ZIP is requested once with both ids and a file named after the app arrives', async () => {
    const o = await openFolder('webkit', 'Mixed')
    await pick(o.page, ['c1.txt', 'sub'], WEBKIT_DESKTOP)
    await press(downloadButton(o.page), WEBKIT_DESKTOP)
    await press(o.page.getByRole('dialog').getByRole('button', { name: t('download.action'), exact: true }), WEBKIT_DESKTOP)
    expect(await until(() => o.downloads.length, (c) => c >= 1, 15_000)).toBe(1)
    expect(o.downloads[0]).toMatch(/\.zip$/)
    expect(o.archiveRequests).toHaveLength(1)
    expect((JSON.parse(o.archiveRequests[0]) as { ids: string[]; format: string }).ids).toHaveLength(2)
  })
})

describe('the limit from Settings decides (Chromium and WebKit)', () => {
  for (const engine of ENGINES) {
    test(`${engine}: 300 MB in two files go one by one at 1 GB, and become an archive after the limit is set to 250 MB`, async () => {
      const mode: Mode = { engine, phone: false }
      const o = await openFolder(engine, 'Midsize')
      await pick(o.page, ['m1.txt', 'm2.txt'], mode)
      await press(downloadButton(o.page), mode)
      expect(await waitDownloads(o, 2)).toEqual(['m1.txt', 'm2.txt'])
      expect(await o.page.getByText(t('download.summary.other', { n: 2 })).count()).toBe(0)

      await o.page.goto(`${server.url}/settings`)
      await o.page.getByRole('heading', { name: t('st.dl.title') }).waitFor()
      const select = o.page.getByLabel(t('st.dl.limit'))
      expect(await select.inputValue()).toBe(String(GB))
      await shot(o.page, `settings-downloads-${engine}`, engine === 'chromium' ? 'r113' : 'r113-webkit')
      await select.selectOption({ value: String(250 * MB) })
      await o.page.getByText(t('st.saved'), { exact: true }).waitFor()
      expect(await o.page.evaluate(() => localStorage.getItem('download.limit'))).toBe(String(250 * MB))

      await o.page.goto(`${server.url}/files/${folders.get('Midsize')}`)
      const before = o.downloads.length
      await pick(o.page, ['m1.txt', 'm2.txt'], mode)
      await press(downloadButton(o.page), mode)
      await o.page.getByText(t('download.summary.other', { n: 2 })).waitFor()
      await Bun.sleep(1500)
      expect(o.downloads).toHaveLength(before)
      expect(o.archiveRequests).toEqual([])
    })
  }
})

interface ShareStub {
  /** `share` rejects with this error name on its first call (a tap that expired while the files were fetched). */
  firstCallFails?: string
}

/** Page script: a phone that can share files. Records every call in `window.shared` with what the File objects hold. */
function stubShare(arg: ShareStub): void {
  const calls: { names: string[]; types: string[]; sizes: number[] }[] = []
  Reflect.set(window, 'shared', calls)
  Reflect.set(window, 'canShareAsked', [] as string[][])
  Object.defineProperty(navigator, 'canShare', {
    configurable: true,
    value: (data: { files?: File[] }) => {
      ;(Reflect.get(window, 'canShareAsked') as string[][]).push((data.files ?? []).map((f) => f.type))
      return (data.files ?? []).length > 0
    },
  })
  let first = true
  Object.defineProperty(navigator, 'share', {
    configurable: true,
    value: (data: { files?: File[] }) => {
      const files = data.files ?? []
      if (first && arg.firstCallFails) {
        first = false
        return Promise.reject(new DOMException('expired', arg.firstCallFails))
      }
      first = false
      calls.push({ names: files.map((f) => f.name), types: files.map((f) => f.type), sizes: files.map((f) => f.size) })
      return Promise.resolve()
    },
  })
}

const sharedCalls = (page: Page) => page.evaluate(() => Reflect.get(window, 'shared') as { names: string[]; types: string[]; sizes: number[] }[])

describe('phone: photos go through the share sheet (stubbed navigator.share and canShare)', () => {
  for (const engine of ENGINES) {
    const mode: Mode = { engine, phone: true }
    test(`${engine}: two photos are handed to navigator.share as File objects, nothing is downloaded, a toast confirms`, async () => {
      const o = await openFolder<ShareStub>(engine, 'Pics', { phone: true, stub: { script: stubShare, arg: {} } })
      // the stub only means something when the page really treats this as a phone
      expect(await o.page.evaluate(() => window.matchMedia('(pointer: coarse)').matches)).toBe(true)
      await pick(o.page, ['p1.png', 'p2.png'], mode)
      await press(downloadButton(o.page), mode)
      await o.page.getByText(t('download.shared.other', { n: 2 })).waitFor()
      expect(await sharedCalls(o.page)).toEqual([{ names: ['p1.png', 'p2.png'], types: ['image/png', 'image/png'], sizes: [PNG.length, PNG.length] }])
      await Bun.sleep(1000)
      expect(o.downloads).toEqual([])
      expect(o.archiveRequests).toEqual([])
    })

    test(`${engine}: when the first share is refused for lack of a fresh tap, the Ready sheet appears and its Share button shares the same files`, async () => {
      const o = await openFolder<ShareStub>(engine, 'Pics', { phone: true, scheme: 'dark', stub: { script: stubShare, arg: { firstCallFails: 'NotAllowedError' } } })
      await pick(o.page, ['p1.png', 'p2.png'], mode)
      await press(downloadButton(o.page), mode)
      const sheet = o.page.getByRole('dialog', { name: t('download.ready.title.other', { n: 2 }) })
      await sheet.waitFor()
      expect(await sharedCalls(o.page)).toEqual([])
      await shot(o.page, `ready-sheet-phone-dark-${engine}`, engine === 'chromium' ? 'r113' : 'r113-webkit')
      await press(sheet.getByRole('button', { name: t('download.ready.share') }), mode)
      await o.page.getByText(t('download.shared.other', { n: 2 })).waitFor()
      await sheet.waitFor({ state: 'hidden' })
      expect(await sharedCalls(o.page)).toEqual([{ names: ['p1.png', 'p2.png'], types: ['image/png', 'image/png'], sizes: [PNG.length, PNG.length] }])
      expect(o.downloads).toEqual([])
    })

    test(`${engine}: closing the share sheet (AbortError) is the person's choice: no download, no error`, async () => {
      const o = await openFolder<ShareStub>(engine, 'Pics', { phone: true, stub: { script: stubShare, arg: { firstCallFails: 'AbortError' } } })
      await pick(o.page, ['p1.png', 'p2.png'], mode)
      await press(downloadButton(o.page), mode)
      await o.page.getByRole('dialog').waitFor({ state: 'hidden' })
      await Bun.sleep(1500)
      expect(o.downloads).toEqual([])
      expect(await o.page.getByText(t('download.shared.other', { n: 2 })).count()).toBe(0)
    })

    test(`${engine}: a text file in the selection keeps the share sheet closed: files go one by one`, async () => {
      const o = await openFolder<ShareStub>(engine, 'PicAndText', { phone: true, stub: { script: stubShare, arg: {} } })
      await pick(o.page, ['q1.png', 'q2.txt'], mode)
      await press(downloadButton(o.page), mode)
      expect(await waitDownloads(o, 2)).toEqual(['q1.png', 'q2.txt'])
      expect(await sharedCalls(o.page)).toEqual([])
    })
  }
})

interface PickerStub {
  /** Files the folder already holds. */
  existing: string[]
  /** Names whose first write fails with a DOMException (the folder refuses the bytes); `window.refuse.clear()` lets them through. */
  refuse: string[]
}

/** Page script: `showDirectoryPicker` answers with an in-memory folder named "Fake Folder"; its content is `window.folder` (name to text). */
function stubPicker(arg: PickerStub): void {
  const files = new Map<string, Uint8Array>(arg.existing.map((name) => [name, new TextEncoder().encode('already here')]))
  const refuse = new Set(arg.refuse)
  Reflect.set(window, 'folder', files)
  Reflect.set(window, 'refuse', refuse)
  Reflect.set(window, 'pickerAsked', 0)
  const handle = (name: string) => ({
    createWritable: () => {
      const parts: Uint8Array[] = []
      return Promise.resolve(
        new WritableStream<Uint8Array>({
          write(chunk) {
            if (refuse.has(name.replace(/\.part$/, ''))) throw new DOMException('disk refused', 'NotAllowedError')
            parts.push(chunk)
          },
          close() {
            const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
            let at = 0
            for (const p of parts) (all.set(p, at), (at += p.length))
            files.set(name, all)
          },
        }),
      )
    },
    move: (to: string) => {
      files.set(to, files.get(name) ?? new Uint8Array())
      files.delete(name)
      return Promise.resolve()
    },
  })
  const directory = {
    name: 'Fake Folder',
    getFileHandle: (name: string, options?: { create: boolean }) => {
      if (!files.has(name)) {
        if (!options?.create) return Promise.reject(new DOMException('missing', 'NotFoundError'))
        files.set(name, new Uint8Array())
      }
      return Promise.resolve(handle(name))
    },
    removeEntry: (name: string) => {
      files.delete(name)
      return Promise.resolve()
    },
  }
  Reflect.set(window, 'showDirectoryPicker', () => {
    Reflect.set(window, 'pickerAsked', (Reflect.get(window, 'pickerAsked') as number) + 1)
    return Promise.resolve(directory)
  })
}

const savedFolder = (page: Page) =>
  page.evaluate(() => Object.fromEntries([...(Reflect.get(window, 'folder') as Map<string, Uint8Array>)].map(([name, bytes]) => [name, new TextDecoder().decode(bytes)])))

describe('desktop: several files are saved into a folder the person picks (stubbed showDirectoryPicker, in-memory folder)', () => {
  for (const engine of ENGINES) {
    const mode: Mode = { engine, phone: false }
    const open = (refuse: string[] = [], existing: string[] = []) => openFolder<PickerStub>(engine, 'Pair', { stub: { script: stubPicker, arg: { existing, refuse } } })
    const pickDialog = (page: Page) => page.getByRole('dialog', { name: t('download.pick.title.other', { n: 2 }) })

    test(`${engine}: Download offers the folder, picking saves every file with its content, the done state names the folder and no temporary name is left`, async () => {
      const o = await open()
      await pick(o.page, ['a1.txt', 'a2.txt'], mode)
      await press(downloadButton(o.page), mode)
      await pickDialog(o.page).waitFor()
      expect(await o.page.evaluate(() => Reflect.get(window, 'pickerAsked'))).toBe(0) // the picker needs its own tap
      await press(o.page.getByRole('button', { name: t('download.pick.go') }), mode)
      await o.page.getByRole('dialog', { name: t('download.folder.done_t.other', { n: 2, folder: 'Fake Folder' }) }).waitFor()
      expect(await savedFolder(o.page)).toEqual({ 'a1.txt': 'first file', 'a2.txt': 'second file' })
      await shot(o.page, `folder-done-${engine}`, engine === 'chromium' ? 'r113' : 'r113-webkit')
      expect(o.downloads).toEqual([])
      expect(o.archiveRequests).toEqual([])
    })

    test(`${engine}: a file that is already in the folder is not overwritten: the new one gets "(1)"`, async () => {
      const o = await open([], ['a1.txt'])
      await pick(o.page, ['a1.txt', 'a2.txt'], mode)
      await press(downloadButton(o.page), mode)
      await press(o.page.getByRole('button', { name: t('download.pick.go') }), mode)
      await o.page.getByRole('dialog', { name: t('download.folder.done_t.other', { n: 2, folder: 'Fake Folder' }) }).waitFor()
      expect(await savedFolder(o.page)).toEqual({ 'a1.txt': 'already here', 'a1 (1).txt': 'first file', 'a2.txt': 'second file' })
    })

    test(`${engine}: a file the folder refuses is listed as failed with Retry, the other one stays saved, and Retry saves it`, async () => {
      const o = await open(['a2.txt'])
      await pick(o.page, ['a1.txt', 'a2.txt'], mode)
      await press(downloadButton(o.page), mode)
      await press(o.page.getByRole('button', { name: t('download.pick.go') }), mode)
      await o.page.getByRole('dialog', { name: t('download.folder.fail_t.one', { n: 1 }) }).waitFor()
      expect(await savedFolder(o.page)).toEqual({ 'a1.txt': 'first file' }) // the refused file left no half file behind
      await o.page.getByText(t('download.reason.disk')).waitFor()
      await o.page.evaluate(() => (Reflect.get(window, 'refuse') as Set<string>).clear())
      await press(o.page.getByRole('button', { name: `${t('download.retry')}: a2.txt` }), mode)
      await o.page.getByRole('dialog', { name: t('download.folder.done_t.other', { n: 2, folder: 'Fake Folder' }) }).waitFor()
      expect(await savedFolder(o.page)).toEqual({ 'a1.txt': 'first file', 'a2.txt': 'second file' })
    })

    test(`${engine}: cancelling in the pick dialog starts nothing`, async () => {
      const o = await open()
      await pick(o.page, ['a1.txt', 'a2.txt'], mode)
      await press(downloadButton(o.page), mode)
      await pickDialog(o.page).waitFor()
      await press(pickDialog(o.page).getByRole('button', { name: t('files.cancel') }), mode)
      await pickDialog(o.page).waitFor({ state: 'hidden' })
      expect(await o.page.evaluate(() => Reflect.get(window, 'pickerAsked'))).toBe(0)
      expect(await savedFolder(o.page)).toEqual({})
      expect(o.downloads).toEqual([])
    })
  }
})
