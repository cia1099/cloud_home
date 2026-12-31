// R-120 folder upload that is safe for a migration (design/import-spec.md sections 1, 2 and 4).
//
// What is not a real drop: Playwright cannot drag a folder in from the desktop, so `dropFolder` sends a `drop` event
// whose items answer `webkitGetAsEntry` with made-up entries around real `File` objects. The app's reading of the
// entries, the comparison with the box and the uploads are real. The folder picker test hands the browser a real folder.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Browser, BrowserContextOptions, Locator, Page } from 'playwright-core'
import { translate, type Locale } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { ENGINES, launch, startServer, USER_PASSWORD, type Engine, type Server } from './harness'
import { shot } from './media'
import { api, folder, register, upload, type Account } from './photos_data'

const t = (key: MessageKey, params?: Record<string, string | number>, locale: Locale = 'en') => translate(locale, key, params)

let server: Server
let users = 0
const browsers = new Map<Engine, Browser>()

beforeAll(async () => {
  server = await startServer({ MAX_UPLOAD_SIZE_MB: '1' })
  for (const engine of ENGINES) browsers.set(engine, await launch(engine))
}, 120_000)

afterAll(async () => {
  for (const browser of browsers.values()) await browser.close()
  server?.stop()
})

/** A new account for each test, so that every one starts with an empty drive. */
async function open(engine: Engine, options: BrowserContextOptions = {}): Promise<{ page: Page; who: Account }> {
  const who = await register(server.url, `mover${++users}`, USER_PASSWORD)
  const context = await browsers.get(engine)!.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 }, ...options })
  context.setDefaultTimeout(15_000)
  expect((await context.request.post(server.url + '/api/v1/auth/login', { data: { identifier: who.email, password: USER_PASSWORD } })).status()).toBe(200)
  const page = await context.newPage()
  await page.goto(server.url + '/files')
  await page.locator('.fpage').waitFor()
  return { page, who }
}

/** `path` or `path:bytes`; a folder ends in a slash. */
async function dropFolder(page: Page, paths: string[], modified = Date.UTC(2019, 2, 5, 12)): Promise<void> {
  await page.evaluate(
    ({ paths, modified }) => {
      interface Node {
        name: string
        file?: File
        children: Node[]
      }
      const root: Node = { name: '', children: [] }
      for (const path of paths) {
        const [at, size = '4'] = path.split(':')
        const parts = at.split('/')
        const last = parts.pop()!
        let here = root
        for (const part of parts) {
          let next = here.children.find((child) => child.name === part && !child.file)
          if (!next) here.children.push((next = { name: part, children: [] }))
          here = next
        }
        if (last) here.children.push({ name: last, file: new File([new Uint8Array(Number(size))], last, { lastModified: modified }), children: [] })
      }
      const entry = (node: Node): unknown => ({
        name: node.name,
        isFile: !!node.file,
        isDirectory: !node.file,
        file: (done: (file: File) => void) => done(node.file!),
        createReader: () => {
          let at = 0
          return { readEntries: (done: (batch: unknown[]) => void) => done(node.children.slice(at, (at += 100)).map(entry)) }
        },
      })
      const items = root.children.map((node) => ({ kind: 'file', webkitGetAsEntry: () => entry(node), getAsFile: () => node.file ?? null }))
      const event = new Event('drop', { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'dataTransfer', { value: { types: ['Files'], items } })
      document.querySelector('.fpage h1')!.dispatchEvent(event)
    },
    { paths, modified },
  )
}

interface Item {
  id: string
  name: string
  file_type: 'file' | 'folder'
  size_bytes: number
  updated_at: string
}

/** Every item of the drive as `path` (folders end in a slash), with its data. */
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
const names = async (who: Account) => [...(await tree(who)).keys()].sort()

const panel = (page: Page) => page.locator('section.up')
const title = (page: Page) => panel(page).locator('.up-h b')
const titled = (page: Page, text: string) => panel(page).locator('.up-h b', { hasText: text }).waitFor()
const row = (page: Page) => panel(page).locator('.up-row')
/** WebKit on a locked screen delivers the mouse to the wrong place, so there the event is dispatched. */
const press = (page: Page, target: Locator) => (page.context().browser()!.browserType().name() === 'webkit' ? target.dispatchEvent('click') : target.click())
const button = (page: Page, key: MessageKey) => page.getByRole('button', { name: t(key), exact: true })

/**
 * Holds every upload for `ms` before it is sent. In the page, not with `page.route`: WebKit loses the file's bytes of a
 * request that is intercepted and passed on.
 */
const slowUploads = (page: Page, ms: number) =>
  page.evaluate((ms) => {
    const { send, abort } = XMLHttpRequest.prototype
    const held = new WeakMap<XMLHttpRequest, number>()
    XMLHttpRequest.prototype.send = function (body) {
      if (!(body instanceof FormData)) return send.call(this, body)
      held.set(this, window.setTimeout(() => (held.delete(this), send.call(this, body)), ms))
    }
    XMLHttpRequest.prototype.abort = function () {
      if (!held.has(this)) return abort.call(this)
      window.clearTimeout(held.get(this))
      held.delete(this)
      this.dispatchEvent(new ProgressEvent('abort'))
    }
  }, ms)

/** The names on the box, with every file checked to have arrived whole (4 bytes). */
async function whole(who: Account): Promise<string[]> {
  const items = await tree(who)
  for (const item of items.values()) if (item.file_type === 'file') expect(item.size_bytes).toBe(4)
  return [...items.keys()].sort()
}

describe.each([...ENGINES])('R-120 in %s', (engine) => {
  test('merges at two levels, skips what is there, numbers another size once, makes empty folders, names the too large', async () => {
    const { page, who } = await open(engine)
    const trip = await folder(server.url, who, 'Trip')
    const day = await folder(server.url, who, 'Day 1', trip)
    await upload(server.url, who, 'a.txt', Buffer.alloc(4), 'text/plain', day)
    await upload(server.url, who, 'b.txt', Buffer.alloc(3), 'text/plain', day)
    const drop = ['Trip/Day 1/a.txt', 'Trip/Day 1/b.txt:7', 'Trip/Day 1/c.txt', 'Trip/Day 2/d.txt', 'Trip/Empty/', 'Trip/.DS_Store', 'Trip/video.mov:2000000']
    const expected = ['Trip/', 'Trip/Day 1/', 'Trip/Day 1/a.txt', 'Trip/Day 1/b(1).txt', 'Trip/Day 1/b.txt', 'Trip/Day 1/c.txt', 'Trip/Day 2/', 'Trip/Day 2/d.txt', 'Trip/Empty/']

    await dropFolder(page, drop)
    await titled(page, translate('en', 'upload.title.partial.one'))
    expect(await names(who)).toEqual(expected)
    const text = await row(page).innerText()
    expect(text).toContain(`${t('upload.sum.done', { n: 3 })} · ${t('upload.there', { n: 1 })}`)
    expect(text).toContain(t('upload.sum.large', { n: 1 }))
    expect(text).toContain(t('upload.sum.renamed', { n: 1 }))
    expect(await row(page).count()).toBe(1)
    // The file's own date is the box's date.
    expect((await tree(who)).get('Trip/Day 1/c.txt')!.updated_at).toStartWith('2019-03-05')
    await shot(page, `${engine}-problems`, 'R-120')

    await press(page, button(page, 'upload.details'))
    const details = page.getByRole('dialog', { name: t('upload.details.title') })
    expect(await details.innerText()).toContain('video.mov')
    await press(page, details.locator('summary', { hasText: t('upload.details.renamed') }))
    expect(await details.innerText()).toContain('Day 1/b.txt')
    await shot(page, `${engine}-details`, 'R-120')
    // On a short phone the list scrolls and the buttons stay in view.
    await page.setViewportSize({ width: 390, height: 420 })
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.waitForTimeout(600) // the dialog comes up as a sheet at this width
    const done = (await button(page, 'share.done').boundingBox())!
    expect(done.y + done.height).toBeLessThanOrEqual(420)
    await shot(page, `${engine}-details-390-dark`, 'R-120')
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.emulateMedia({ colorScheme: 'light' })
    await press(page, button(page, 'share.done'))
    await details.waitFor({ state: 'detached' })

    // The same again: nothing is sent, no second numbered copy.
    await dropFolder(page, drop)
    await panel(page).getByText(`${t('upload.there', { n: 4 })}`).waitFor()
    await titled(page, translate('en', 'upload.title.partial.one'))
    expect(await names(who)).toEqual(expected)

    // The date in the list.
    await page.goto(`${server.url}/files/${(await tree(who)).get('Trip/Day 1/')!.id}`)
    await press(page, page.getByRole('button', { name: t('files.view.list') }))
    await page.locator('.lrow', { hasText: 'c.txt' }).locator('.col-date', { hasText: 'Mar 5, 2019' }).waitFor()
    await shot(page, `${engine}-date`, 'R-120')
    await page.context().close()
  })

  test('a stopped upload goes on with Continue, and a later drop of the same folder sends nothing', async () => {
    const { page, who } = await open(engine)
    const drop = Array.from({ length: 6 }, (_, i) => `Work/f${i}.txt`)
    await slowUploads(page, 3000)
    await dropFolder(page, drop)
    await panel(page).getByText('2 of 6 files').waitFor()
    await press(page, panel(page).getByRole('button', { name: t('upload.close') }))
    const ask = page.getByRole('dialog', { name: t('upload.cancel_all.title') })
    await ask.getByText(t('upload.cancel_all.resume')).waitFor()
    // Return keeps it going.
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe(t('upload.cancel_all.keep'))
    await shot(page, `${engine}-stopask`, 'R-120')
    await page.keyboard.press('Enter')
    await ask.waitFor({ state: 'detached' })
    await press(page, panel(page).getByRole('button', { name: t('upload.close') }))
    await press(page, button(page, 'upload.cancel_all.confirm'))
    await titled(page, t('upload.title.cancelled'))
    const stopped = await row(page).innerText()
    const [, uploaded] = /(\d+) uploaded/.exec(stopped)!
    const [, cancelled] = /(\d+) cancelled/.exec(stopped)!
    expect(Number(uploaded) + Number(cancelled)).toBe(6)
    await shot(page, `${engine}-stopped`, 'R-120')
    await press(page, button(page, 'upload.continue'))
    await titled(page, t('upload.title.done'))
    const all = ['Work/', ...drop].sort()
    expect(await whole(who)).toEqual(all)
    await dropFolder(page, drop)
    await titled(page, t('upload.title.there'))
    expect(await whole(who)).toEqual(all)
    await page.context().close()
  })

  test('adding the same folder again after a reload sends only what is missing', async () => {
    const { page, who } = await open(engine)
    const drop = Array.from({ length: 6 }, (_, i) => `Work/f${i}.txt`)
    await slowUploads(page, 700)
    await dropFolder(page, drop)
    await panel(page).getByText('2 of 6 files').waitFor()
    page.once('dialog', (dialog) => void dialog.accept())
    await page.reload()
    await page.locator('.fpage').waitFor()
    const before = (await tree(who)).size - 1
    expect(before).toBeLessThan(6)
    await dropFolder(page, drop)
    await titled(page, t('upload.title.done'))
    expect(await row(page).innerText()).toContain(`${t('upload.sum.done', { n: 6 - before })} · ${t('upload.there', { n: before })}`)
    expect(await whole(who)).toEqual(['Work/', ...drop].sort())
    await page.context().close()
  })

  test('pauses while offline and goes on by itself without a second copy', async () => {
    const { page, who } = await open(engine)
    const drop = Array.from({ length: 5 }, (_, i) => `Docs/f${i}.txt`)
    await slowUploads(page, 600)
    await dropFolder(page, drop)
    await panel(page).getByText('2 of 5 files').waitFor()
    await page.context().setOffline(true)
    await titled(page, t('upload.title.paused'))
    await panel(page).locator('.st', { hasText: t('upload.paused.offline') }).waitFor()
    expect(await row(page).innerText()).not.toContain('failed')
    await shot(page, `${engine}-offline`, 'R-120')
    await page.context().setOffline(false)
    await titled(page, t('upload.title.done'))
    expect(await whole(who)).toEqual(['Docs/', ...drop].sort())
    await page.context().close()
  })

  test('a full drive pauses until Try Again; a missing drive goes on by itself', async () => {
    const { page, who } = await open(engine)
    let code: [number, string] = [507, 'INSUFFICIENT_STORAGE']
    await page.route('**/api/v1/files/upload', (route) => route.fulfill({ status: code[0], json: { error: { code: code[1], message: 'x' } } }))
    await dropFolder(page, ['Box/a', 'Box/b', 'Box/c'])
    await panel(page).locator('.st', { hasText: t('upload.paused.full') }).waitFor()
    await shot(page, `${engine}-full`, 'R-120')
    code = [503, 'DRIVE_UNAVAILABLE']
    await press(page, panel(page).getByRole('button', { name: t('retry'), exact: true }))
    await panel(page).locator('.st', { hasText: t('upload.paused.drive') }).waitFor()
    await shot(page, `${engine}-drive`, 'R-120')
    await page.unrouteAll({ behavior: 'wait' })
    await titled(page, t('upload.title.done'))
    expect(await whole(who)).toEqual(['Box/', 'Box/a', 'Box/b', 'Box/c'])
    await page.context().close()
  })

  test('the folder picker merges and keeps the date of real files', async () => {
    const { page, who } = await open(engine)
    const dir = mkdtempSync(join(tmpdir(), 'ch-pick-'))
    try {
      mkdirSync(join(dir, 'Papers', '2018'), { recursive: true })
      for (const name of ['2018/tax.txt', 'note.txt']) {
        writeFileSync(join(dir, 'Papers', name), 'x')
        utimesSync(join(dir, 'Papers', name), new Date('2018-04-09T08:00:00Z'), new Date('2018-04-09T08:00:00Z'))
      }
      await folder(server.url, who, 'Papers')
      await page.locator('input[webkitdirectory]').setInputFiles(join(dir, 'Papers'))
      await titled(page, t('upload.title.done'))
      expect(await names(who)).toEqual(['Papers/', 'Papers/2018/', 'Papers/2018/tax.txt', 'Papers/note.txt'])
      expect((await tree(who)).get('Papers/2018/tax.txt')!.updated_at).toStartWith('2018-04-09T08:00:00')
    } finally {
      rmSync(dir, { recursive: true, force: true })
      await page.context().close()
    }
  })

  test('the panel at three widths, light and dark, and in Chinese', async () => {
    for (const [width, scheme, locale, tag] of [
      [390, 'light', 'en', 'en-US'],
      [390, 'dark', 'zh-Hant', 'zh-TW'],
      [800, 'light', 'zh-Hans', 'zh-CN'],
      [800, 'dark', 'en', 'en-US'],
      [1280, 'light', 'zh-Hant', 'zh-TW'],
      [1280, 'dark', 'en', 'en-US'],
    ] as const) {
      const { page } = await open(engine, { viewport: { width, height: width === 390 ? 844 : 800 }, colorScheme: scheme, locale: tag })
      await slowUploads(page, 30_000)
      await dropFolder(page, ['My Drive/a', 'My Drive/b', 'My Drive/c', 'My Drive/Videos/Wedding 2016.mov:2000000'])
      await panel(page).locator('.pbar').waitFor()
      await shot(page, `${engine}-${width}-${scheme}-${locale}-uploading`, 'R-120')
      const box = (await panel(page).boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
      expect(await title(page).innerText()).toContain('3')
      await page.context().close()
    }
  }, 180_000)
})

test('a long list in Details renders only what is in view; Retry Failed sends those files', async () => {
  const { page, who } = await open('chromium')
  await page.route('**/api/v1/files/upload', (route) => route.fulfill({ status: 500, json: { error: { code: 'INTERNAL_ERROR', message: 'x' } } }))
  await dropFolder(page, Array.from({ length: 250 }, (_, i) => `Many/f${String(i).padStart(3, '0')}`))
  await titled(page, translate('en', 'upload.title.partial.other', { n: 250 }))
  await press(page, button(page, 'upload.details'))
  const details = page.getByRole('dialog', { name: t('upload.details.title') })
  await details.getByText('f000', { exact: true }).waitFor()
  expect(await details.locator('.rrow').count()).toBeLessThan(30)
  await details.locator('.scroller').evaluate((list) => (list.scrollTop = list.scrollHeight))
  await details.getByText('f249', { exact: true }).waitFor()
  await shot(page, 'chromium-details-250', 'R-120')
  await page.unrouteAll({ behavior: 'wait' })
  await press(page, details.getByRole('button', { name: t('upload.retry_failed') }))
  await titled(page, t('upload.title.done'))
  expect((await whole(who)).length).toBe(251)
  await page.context().close()
})

test('10,000 files in 1,000 folders: one row, and a click is answered within 100 ms in every state', async () => {
  const { page, who } = await open('chromium')
  const drop = Array.from({ length: 10_000 }, (_, i) => `Library/dir${Math.floor(i / 10)}/f${i}`)
  /** From a click on the panel's minimize button until the frame after it shows the change. */
  const click = () =>
    page.evaluate(async () => {
      const button = document.querySelector<HTMLButtonElement>('.up [aria-expanded]')!
      const was = button.getAttribute('aria-expanded')
      const start = performance.now()
      button.click()
      while (button.getAttribute('aria-expanded') === was) await new Promise((done) => setTimeout(done))
      await new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
      return Math.round(performance.now() - start)
    })
  const report: Record<string, number> = {}
  let started = Date.now()
  await dropFolder(page, drop)
  await panel(page).locator('.pbar').waitFor({ timeout: 60_000 })
  report['drop to first row, ms'] = Date.now() - started
  report['click while uploading, ms'] = await click()
  await click()
  report['rows in the panel'] = await row(page).count()
  report['DOM nodes in the panel'] = await panel(page).locator('*').count()
  await panel(page).getByText(/\d{3} of 10,000 files/).waitFor({ timeout: 60_000 })
  report['click after 100 files, ms'] = await click()
  await click()
  await page.context().setOffline(true)
  await titled(page, t('upload.title.paused'))
  report['click while paused, ms'] = await click()
  await click()
  await page.context().setOffline(false)
  started = Date.now()
  await press(page, panel(page).getByRole('button', { name: t('upload.close') }))
  await page.getByRole('dialog').waitFor()
  report['X to the question, ms'] = Date.now() - started
  // The stop itself, timed in the page: from the click on Cancel Uploads until the title says so.
  report['click on Cancel Uploads to Stopped, ms'] = await page.evaluate(
    async ({ confirm, stopped }) => {
      const button = [...document.querySelectorAll<HTMLButtonElement>('dialog button')].find((element) => element.textContent === confirm)!
      const start = performance.now()
      button.click()
      while (document.querySelector('.up-h b')!.textContent !== stopped) await new Promise((done) => setTimeout(done))
      await new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
      return Math.round(performance.now() - start)
    },
    { confirm: t('upload.cancel_all.confirm'), stopped: t('upload.title.cancelled') },
  )
  report['click when stopped, ms'] = await click()
  await click()
  // Adding it again: the check of what is there.
  const sent = [...(await tree(who)).values()].filter((item) => item.file_type === 'file').length
  started = Date.now()
  await dropFolder(page, drop)
  await panel(page).getByText(t('upload.there', { n: sent })).waitFor({ timeout: 90_000 })
  report['files already there on the second drop'] = sent
  report['second drop to row, ms'] = Date.now() - started
  console.log(report)
  for (const [what, ms] of Object.entries(report)) if (what.startsWith('click')) expect(ms).toBeLessThan(100)
  expect(report['rows in the panel']).toBe(1)
  await page.context().close()
}, 300_000)
