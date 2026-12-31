// R-125 (SI-17 to SI-19): a family shares a computer. The last screen belongs to the account, not to the browser.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import type { Browser, Locator, Page } from 'playwright-core'
import { translate } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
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
  await press(page, page.getByRole('button', { name: t('auth.sign_out'), exact: true }))
  await page.locator('#identifier').waitFor()
}

/** What the page keeps on the device and in this entry of the history. */
const kept = (page: Page) => page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage), history.state]))

describe.each([...ENGINES])('R-125 last screen in %s', (engine) => {
  test('another account starts at Files, after Sign Out and after an expired session; the same one returns', async () => {
    const a = await register(server.url, `parent${++users}`, USER_PASSWORD)
    const b = await register(server.url, `child${++users}`, USER_PASSWORD)
    const own = await folder(server.url, a, 'Only mine')
    const context = await browsers.get(engine)!.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 } })
    context.setDefaultTimeout(15_000)
    const page = await context.newPage()
    /** The window is named after what is on screen. */
    const shows = (name: string) => page.waitForFunction((title) => document.title === title, `${name} – ${t('app.name')}`)

    await page.goto(`${server.url}/signin`)
    await signIn(page, a)
    await page.goto(`${server.url}/files/${own}`)
    await shows('Only mine')

    // Sign Out, the same person again: where they were.
    await signOut(page)
    await signIn(page, a)
    await shows('Only mine')

    // Sign Out, somebody else: their own start page, and nothing of the folder is left.
    await signOut(page)
    await signIn(page, b)
    await shows(t('files.title'))
    expect(at(page)).toBe('/files')
    expect(await kept(page)).not.toContain(own)

    // A session that expires: the same person returns to the page that was open ...
    /** Opens `link` without a session and answers the page sign-in has to lead back to: the one the refusal came on. */
    const expire = async (link: string): Promise<string> => {
      await context.clearCookies()
      await press(page, page.locator(`nav.side a[href="${link}"]`))
      await page.getByText(t('session.expired')).waitFor()
      // ... and the notice is read with the field that has the cursor (SI-19).
      const described = await page.locator('#identifier').getAttribute('aria-describedby')
      expect(await page.locator(`#${described}`).textContent()).toBe(t('session.expired'))
      return page.evaluate(() => (history.state as { usr: { from: string } }).usr.from)
    }
    // Away from Files first, so that "back to that page" and "to the start page" cannot be mistaken for each other.
    await press(page, page.locator('nav.side a[href="/trash"]'))
    await shows(t('nav.trash'))
    const left = await expire('/shared')
    expect(left).not.toBe('/files')
    await signIn(page, b)
    expect(at(page)).toBe(left)
    // ... and somebody else does not.
    await press(page, page.locator('nav.side a[href="/trash"]'))
    await shows(t('nav.trash'))
    await expire('/shared')
    await signIn(page, a)
    expect(at(page)).toBe('/files')

    // A folder that is gone names the window (SI-18).
    await page.goto(`${server.url}/files/no-such-folder`)
    await page.getByText(t('files.gone.title')).waitFor()
    await shows(t('files.gone.title'))
    await context.close()
  })
})
