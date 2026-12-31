// R-125 (SI-17 to SI-22): a family shares a computer. The last screen belongs to the account, not to the browser.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import type { Browser, Locator, Page } from 'playwright-core'
import { translate } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { dropFiles } from './drop'
import { ENGINES, launch, startServer, USER_PASSWORD, type Engine, type Server } from './harness'
import { folder, register, type Account } from './photos_data'

const t = (key: MessageKey) => translate('en', key)

let server: Server
let users = 0
const browsers = new Map<Engine, Browser>()

beforeAll(async () => {
  server = await startServer()
  for (const engine of ENGINES) browsers.set(engine, await launch(engine))
}, 120_000)

afterAll(async () => {
  for (const browser of browsers.values()) await browser.close()
  server?.stop()
})

/** WebKit on a locked screen delivers the mouse to the wrong place, so there the event is dispatched. */
const press = (page: Page, target: Locator) => (page.context().browser()!.browserType().name() === 'webkit' ? target.dispatchEvent('click') : target.click())
const at = (page: Page) => new URL(page.url()).pathname

async function signIn(page: Page, who: Account): Promise<void> {
  await page.locator('#identifier').fill(who.email)
  await page.locator('input[type=password]').fill(USER_PASSWORD)
  await page.locator('input[type=password]').press('Enter')
  await page.locator('.app').waitFor()
}

async function signOut(page: Page): Promise<void> {
  await press(page, page.locator('nav.side').getByRole('button', { name: t('auth.sign_out'), exact: true }))
  await page.locator('#identifier').waitFor()
}

/** What the page keeps on the device and in this entry of the history. */
const kept = (page: Page) => page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage), history.state]))

describe.each([...ENGINES])('R-125 last screen in %s', (engine) => {
  test('Sign Out forgets the screen; an expired session keeps it, for another account only a fixed address', async () => {
    const a = await register(server.url, `parent${++users}`, USER_PASSWORD)
    const b = await register(server.url, `child${++users}`, USER_PASSWORD)
    const own = await folder(server.url, a, 'Only mine')
    const context = await browsers.get(engine)!.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 } })
    context.setDefaultTimeout(15_000)
    const page = await context.newPage()
    /** The window is named after what is on screen. */
    const shows = (name: string) => page.waitForFunction((title) => document.title === title, `${name} – ${t('app.name')}`)
    /** Opens `path` without a session, signs in as `who` and answers where that led. */
    const opened = async (path: string, who: Account) => {
      await context.clearCookies()
      await page.goto(server.url + path)
      await signIn(page, who)
      return at(page)
    }

    await page.goto(`${server.url}/signin`)
    await signIn(page, a)

    // Sign Out in Settings, the same person again: Files, not Settings (SI-21).
    await page.goto(`${server.url}/settings`)
    await shows(t('settings.title'))
    await signOut(page)
    expect(await page.getByText(t('session.expired')).count()).toBe(0)
    await signIn(page, a)
    await shows(t('files.title'))
    expect(at(page)).toBe('/files')

    // Sign Out in a folder, somebody else: their own start page, and nothing of the folder is left.
    await page.goto(`${server.url}/files/${own}`)
    await shows('Only mine')
    await signOut(page)
    await signIn(page, b)
    await shows(t('files.title'))
    expect(at(page)).toBe('/files')
    expect(await kept(page)).not.toContain(own)

    // A session that expires: the same person returns to the page that was open, and the notice is read with the field
    // that has the cursor (SI-19).
    await press(page, page.locator('nav.side a[href="/trash"]'))
    await shows(t('nav.trash'))
    await context.clearCookies()
    await press(page, page.locator('nav.side a[href="/shared"]'))
    await page.getByText(t('session.expired')).waitFor()
    const described = await page.locator('#identifier').getAttribute('aria-describedby')
    expect(await page.locator(`#${described}`).textContent()).toBe(t('session.expired'))
    await signIn(page, b)
    expect(at(page)).toBe('/shared')

    // Links opened without a session where `b` was last (SI-20): a fixed address is for whoever signs in ...
    expect(await opened('/settings', a)).toBe('/settings')
    expect(await opened('/admin', b)).toBe('/admin')
    // ... and what names something of an account only for that account: `b` was last, so not for `a`.
    expect(await opened(`/files/${own}`, a)).toBe('/files')
    expect(await opened(`/files/${own}`, a)).toBe(`/files/${own}`)
    expect(await opened(`/files/${own}?q=mine`, b)).toBe('/files')
    expect(new URL(page.url()).search).toBe('')
    expect(await kept(page)).not.toContain(own)

    // A folder that is gone names the window (SI-18), and its header says Files alone (SI-22).
    await page.goto(`${server.url}/files/no-such-folder`)
    await page.getByText(t('files.gone.title')).waitFor()
    await shows(t('files.gone.title'))
    expect(await page.locator('.crumbs').textContent()).toBe(t('files.title'))
    await context.close()
  })

  test('what is added on a folder that is gone goes to the top folder (SI-23)', async () => {
    const who = await register(server.url, `parent${++users}`, USER_PASSWORD)
    const context = await browsers.get(engine)!.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 } })
    context.setDefaultTimeout(15_000)
    const page = await context.newPage()
    const gone = async () => {
      await page.goto(`${server.url}/files/no-such-folder`)
      await page.getByText(t('files.gone.title')).waitFor()
    }
    /** `name` is listed in Files, the top folder. */
    const inFiles = async (name: string) => {
      await page.locator('[role=option]').filter({ hasText: name }).waitFor()
      expect(at(page)).toBe('/files')
    }
    const text = (name: string) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(name) })
    await page.goto(`${server.url}/signin`)
    await signIn(page, who)

    await gone()
    await press(page, page.getByRole('button', { name: t('files.new_folder'), exact: true }))
    const field = page.locator('.rename-input')
    await field.fill('From a gone folder')
    await field.press('Enter')
    await inFiles('From a gone folder')

    await gone()
    await page.locator('input[type=file][multiple]').setInputFiles(text('picked.txt'))
    await inFiles('picked.txt')

    await gone()
    await dropFiles(page, [{ path: 'dropped.txt', content: btoa('dropped') }], Date.now())
    await inFiles('dropped.txt')
    await context.close()
  })
})
