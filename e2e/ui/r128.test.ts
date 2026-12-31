// R-128 a new box opens on "Create the first account" (design/app-spec.md section 8, "First run").
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import type { Browser, BrowserContextOptions, Locator, Page } from 'playwright-core'
import { translate, type Locale } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { ENGINES, launch, startServer, USER_PASSWORD, type Engine, type Server } from './harness'
import { shot } from './media'

const t = (key: MessageKey, locale: Locale) => translate(locale, key)
const LOCALES: [Locale, string][] = [['en', 'en-US'], ['zh-Hans', 'zh-CN'], ['zh-Hant', 'zh-TW']]

const browsers = new Map<Engine, Browser>()
const servers = new Map<Engine, Server>()

beforeAll(async () => {
  for (const engine of ENGINES) {
    browsers.set(engine, await launch(engine))
    // An empty box for each engine. No admin password, so that the harness leaves the box as it comes.
    servers.set(engine, await startServer({ ADMIN_PASSWORD: '' }))
  }
}, 120_000)

afterAll(async () => {
  for (const browser of browsers.values()) await browser.close()
  for (const server of servers.values()) server.stop()
})

async function open(engine: Engine, path: string, options: BrowserContextOptions = {}): Promise<Page> {
  const context = await browsers.get(engine)!.newContext({ locale: 'en-US', viewport: { width: 390, height: 844 }, ...options })
  context.setDefaultTimeout(10_000)
  const page = await context.newPage()
  await page.goto(servers.get(engine)!.url + path)
  return page
}

/** WebKit on a locked screen delivers the mouse to the wrong place, so there the event is dispatched. */
const press = (engine: Engine, target: Locator) => (engine === 'webkit' ? target.dispatchEvent('click') : target.click())
const heading = (page: Page) => page.locator('h1')
const at = (page: Page) => new URL(page.url()).pathname

describe.each([...ENGINES])('R-128 in %s', (engine) => {
  for (const [locale, tag] of LOCALES) {
    test(`an empty box, in ${locale}: / opens on the first account, Sign In says there is none`, async () => {
      const page = await open(engine, '/', { locale: tag })
      await heading(page).getByText(t('auth.first.title', locale)).waitFor()
      expect(at(page)).toBe('/register')
      await page.getByText(t('auth.first.sub', locale)).waitFor()
      expect(await page.title()).toBe(`${t('auth.first.title', locale)} – Cloud Home`)
      for (const [width, height, scheme] of [[390, 844, 'light'], [390, 844, 'dark'], [800, 800, 'light'], [1280, 800, 'dark']] as const) {
        await page.setViewportSize({ width, height })
        await page.emulateMedia({ colorScheme: scheme })
        // It fits without scrolling.
        expect(await page.evaluate(() => document.querySelector('.auth')!.scrollHeight - document.querySelector('.auth')!.clientHeight)).toBeLessThanOrEqual(0)
        await shot(page, `${engine}-${locale}-${width}-${scheme}-first`, 'R-128')
      }

      await press(engine, page.getByRole('link', { name: t('auth.sign_in', locale) }))
      await heading(page).getByText(t('auth.sign_in.title', locale)).waitFor()
      expect(at(page)).toBe('/signin')
      await page.locator('#identifier').fill('nobody@example.test')
      await page.locator('input[type=password]').fill(USER_PASSWORD)
      await press(engine, page.getByRole('button', { name: t('auth.sign_in', locale), exact: true }))
      await page.getByRole('alert').getByText(t('auth.first.none', locale)).waitFor()
      expect(await page.locator('[aria-invalid]').count()).toBe(0)
      await shot(page, `${engine}-${locale}-first-signin`, 'R-128')
      await press(engine, page.getByRole('link', { name: t('auth.register', locale) }))
      await heading(page).getByText(t('auth.first.title', locale)).waitFor()
      await page.context().close()
    })
  }

  test('no other page flashes before the box has answered', async () => {
    const page = await open(engine, '/signin')
    const seen: string[] = []
    await page.route('**/api/v1/health', async (route) => {
      await new Promise((done) => setTimeout(done, 800))
      await route.continue()
    })
    await page.goto(servers.get(engine)!.url + '/files')
    for (let i = 0; i < 40; i++) {
      seen.push(...(await heading(page).allInnerTexts()))
      await page.waitForTimeout(50)
    }
    expect([...new Set(seen)]).toEqual([t('auth.first.title', 'en')])
    await page.context().close()
  })

  test('without an answer from /health the box opens on sign-in', async () => {
    const page = await open(engine, '/signin')
    await page.route('**/api/v1/health', (route) => route.abort())
    await page.goto(servers.get(engine)!.url + '/')
    await heading(page).getByText(t('auth.sign_in.title', 'en')).waitFor()
    expect(at(page)).toBe('/signin')
    await page.context().close()
  })

  test('the first account lands on the address asked for; from then on the box opens on sign-in', async () => {
    const page = await open(engine, '/photos')
    await heading(page).getByText(t('auth.first.title', 'en')).waitFor()
    await page.getByRole('textbox', { name: t('auth.display_name', 'en') }).fill('Mei')
    await page.getByRole('textbox', { name: t('auth.email', 'en') }).fill('mei@example.test')
    await page.locator('input[type=password]').fill(USER_PASSWORD)
    await press(engine, page.getByRole('button', { name: t('auth.register', 'en'), exact: true }))
    await page.waitForURL('**/photos')
    await page.context().close()

    const next = await open(engine, '/')
    await heading(next).getByText(t('auth.sign_in.title', 'en')).waitFor()
    expect(at(next)).toBe('/signin')
    await next.locator('#identifier').fill('mei@example.test')
    await next.locator('input[type=password]').fill('not the password')
    await press(engine, next.getByRole('button', { name: t('auth.sign_in', 'en'), exact: true }))
    await next.getByRole('alert').getByText(t('auth.wrong_credentials', 'en')).waitFor()
    await press(engine, next.getByRole('link', { name: t('auth.register', 'en') }))
    await heading(next).getByText(t('auth.register.title', 'en')).waitFor()
    expect(await next.title()).toBe(`${t('auth.register.title', 'en')} – Cloud Home`)
    await next.context().close()
  })
})
