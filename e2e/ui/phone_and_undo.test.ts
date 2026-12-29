// Two things that move under a finger. (1) A wrong phone number shows its error when the field is left, also when it is
// left by pressing the country button: one press must still open the country list. (2) The Undo toast after Move to
// Trash, in WebKit too, at a phone, a tablet and a wide window: in the window, on top, and it brings the file back.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import type { Browser, BrowserContext, Locator } from 'playwright-core'
import { t as translate } from './chat_stub'
import { ENGINES, launch, startServer, USER_PASSWORD, type Engine, type Server } from './harness'
import { shot } from './media'
import { api, register, upload, type Account } from './photos_data'

const t = (key: Parameters<typeof translate>[1], params?: Parameters<typeof translate>[2]) => translate('en', key, params)

let server: Server
let me: Account
const browsers = {} as Record<Engine, Browser>

beforeAll(async () => {
  server = await startServer()
  me = await register(server.url, 'press-owner', USER_PASSWORD)
  for (const engine of ENGINES) browsers[engine] = await launch(engine)
}, 60_000)
afterAll(async () => {
  for (const browser of Object.values(browsers)) await browser.close()
  server?.stop()
})

const SCREENS = [
  { name: 'desktop', width: 1280, height: 860, touch: false },
  { name: 'phone', width: 390, height: 844, touch: true },
  { name: 'short phone', width: 390, height: 560, touch: true },
]

async function context(engine: Engine, screen: { width: number; height: number; touch: boolean }): Promise<BrowserContext> {
  const ctx = await browsers[engine].newContext({ locale: 'en-US', viewport: screen, hasTouch: screen.touch })
  ctx.setDefaultTimeout(10_000)
  return ctx
}

/** One press, by mouse or finger, and the list is open. */
async function pressOpensList(country: Locator, touch: boolean) {
  await (touch ? country.tap() : country.click())
  await country.page().getByRole('listbox', { name: t('account.country.all') }).waitFor({ timeout: 3000 })
  expect(await country.getAttribute('aria-expanded')).toBe('true')
}

describe('the country button after a wrong phone number', () => {
  test.each(SCREENS)('Register ($name)', async (screen) => {
    const ctx = await context('chromium', screen)
    const page = await ctx.newPage()
    await page.goto(`${server.url}/register`)
    await page.getByRole('group', { name: t('auth.method') }).getByRole('button', { name: t('auth.phone') }).click()
    await page.getByRole('textbox', { name: t('auth.phone') }).fill('12')
    const country = page.locator('.cc-btn')
    await pressOpensList(country, screen.touch)
    // the number was refused on the way, so the press was made while the page changed
    await page.getByText(/doesn’t look right/).waitFor()
    await ctx.close()
  }, 60_000)

  test.each(SCREENS)('Settings, Add Phone Number ($name)', async (screen) => {
    const ctx = await context('chromium', screen)
    expect((await ctx.request.post(`${server.url}/api/v1/auth/login`, { data: { identifier: me.email, password: USER_PASSWORD } })).status()).toBe(200)
    const page = await ctx.newPage()
    await page.goto(`${server.url}/settings`)
    await page.getByRole('button', { name: t('account.add'), exact: true }).click()
    const dialog = page.getByRole('dialog', { name: t('account.id.title.add.phone') })
    await dialog.getByRole('textbox', { name: t('auth.phone') }).fill('12')
    await pressOpensList(dialog.locator('.cc-btn'), screen.touch)
    await dialog.getByText(/doesn’t look right/).waitFor()
    await ctx.close()
  }, 60_000)
})

describe.each(ENGINES)('the Undo toast after Move to Trash (%s)', (engine) => {
  test.each([390, 800, 1680])('%p px: shown inside the window, on top, and Undo brings the file back', async (width) => {
    const name = `undo-${engine}-${width}.txt`
    const id = await upload(server.url, me, name, Buffer.from('x'), 'text/plain')
    const ctx = await context(engine, { width, height: 800, touch: width < 700 })
    expect((await ctx.request.post(`${server.url}/api/v1/auth/login`, { data: { identifier: me.email, password: USER_PASSWORD } })).status()).toBe(200)
    const page = await ctx.newPage()
    await page.goto(`${server.url}/files`)
    // With this Mac's screen locked, Playwright's WebKit delivers mouse coordinates to the wrong place: there the press is
    // sent to the element, and what is under the middle of Undo is asked of the page.
    const press = (target: Locator) => (engine === 'webkit' ? target.dispatchEvent('click') : target.click())
    if (width < 700) await press(page.getByRole('button', { name: t('files.select_item', { name }), exact: true }))
    await press(page.getByRole('button', { name: t('files.actions', { name }), exact: true }))
    await press(page.getByRole('menuitem', { name: t('files.delete'), exact: true }))
    const undo = page.locator('.toast').getByRole('button', { name: t('files.undo') })
    await undo.waitFor()
    await page.waitForTimeout(500) // its entrance
    expect(
      await undo.evaluate((el) => {
        const r = el.getBoundingClientRect()
        const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        return { inside: r.x >= 0 && r.y >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, onTop: el.contains(top) }
      }),
    ).toEqual({ inside: true, onTop: true })
    await shot(page, `${engine}-${width}-undo`, 'r123')
    const gone = async () => ((await (await api(server.url, '/trash', { token: me.token })).text()).includes(name))
    expect(await gone()).toBe(true)
    await press(undo)
    await page.getByRole('option', { name: new RegExp(name.replaceAll('.', '\\.')) }).waitFor()
    expect(await gone()).toBe(false)
    expect((await api(server.url, `/files/${id}`, { method: 'DELETE', token: me.token })).ok).toBe(true)
    await ctx.close()
  }, 60_000)
})
