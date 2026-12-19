import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import type { Browser, BrowserContext, Page } from 'playwright-core'
import { LOCALES, LOCALE_NAMES, translate, type Locale } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { ADMIN_PASSWORD, launch, startServer, USER_PASSWORD, type Server } from './harness'
import { shot } from './media'

let server: Server
let browser: Browser

beforeAll(async () => {
  server = await startServer()
  browser = await launch()
})
afterAll(async () => {
  await browser?.close()
  server?.stop()
})

async function page(locale: string, scheme: 'light' | 'dark' = 'light'): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({ locale, colorScheme: scheme, viewport: { width: 1280, height: 800 } })
  ctx.setDefaultTimeout(10_000)
  return { ctx, page: await ctx.newPage() }
}

const t = (locale: Locale, key: MessageKey, params?: Record<string, string | number>) => translate(locale, key, params)

describe('browser-language auto-detection (nothing stored)', () => {
  const cases: [string, Locale][] = [
    ['zh-TW', 'zh-Hant'],
    ['zh-HK', 'zh-Hant'],
    ['zh-Hant', 'zh-Hant'],
    ['zh-CN', 'zh-Hans'],
    ['zh-SG', 'zh-Hans'],
    ['zh', 'zh-Hans'],
    ['en-US', 'en'],
    ['en-GB', 'en'],
    ['fr-FR', 'en'],
    ['de-DE', 'en'],
    ['ja-JP', 'en'],
  ]
  test.each(cases)('browser language %s shows the %s UI', async (browserLang, expected) => {
    const { ctx, page: p } = await page(browserLang)
    await p.goto(server.url + '/signin')
    await p.getByRole('heading', { name: t(expected, 'auth.sign_in.title') }).waitFor()
    expect(await p.locator('html').getAttribute('lang')).toBe(expected)
    await ctx.close()
  })
})

describe('language and appearance choices', () => {
  test('the language switch on the sign-in page overrides detection and survives a reload', async () => {
    const { ctx, page: p } = await page('zh-TW')
    await p.goto(server.url + '/signin')
    await p.getByRole('button', { name: LOCALE_NAMES.en, exact: true }).click()
    await p.getByRole('heading', { name: t('en', 'auth.sign_in.title') }).waitFor()
    await p.reload()
    await p.getByRole('heading', { name: t('en', 'auth.sign_in.title') }).waitFor()
    expect(await p.locator('html').getAttribute('lang')).toBe('en')
    await ctx.close()
  })

  test.each(LOCALES)('Settings switches appearance and language (%s)', async (locale) => {
    const { ctx, page: p } = await page('en-US', 'light')
    await p.goto(server.url + '/register')
    await p.getByLabel('Display name').fill(`Prefs ${locale}`)
    await p.getByLabel('Email', { exact: true }).fill(`prefs-${locale}@example.test`)
    await p.getByLabel('Password', { exact: true }).fill(USER_PASSWORD)
    await p.getByRole('button', { name: 'Create Account', exact: true }).click()
    await p.getByText(t('en', 'files.empty.title')).waitFor()
    await p.goto(server.url + '/settings')
    await p.getByRole('button', { name: LOCALE_NAMES[locale], exact: true }).click()
    await p.getByRole('heading', { name: t(locale, 'settings.title') }).waitFor()

    const theme = () => p.locator('html').getAttribute('data-theme')
    expect(await theme()).toBe('light') // Automatic follows the system (light)
    await p.getByRole('button', { name: t(locale, 'settings.appearance.dark'), exact: true }).click()
    expect(await theme()).toBe('dark')
    await p.reload()
    expect(await theme()).toBe('dark') // remembered
    await p.getByRole('button', { name: t(locale, 'settings.appearance.light'), exact: true }).click()
    expect(await theme()).toBe('light')
    await p.getByRole('button', { name: t(locale, 'settings.appearance.auto'), exact: true }).click()
    await p.emulateMedia({ colorScheme: 'dark' })
    await p.waitForFunction(() => document.documentElement.dataset.theme === 'dark') // Automatic follows a system change live
    expect(await theme()).toBe('dark')
    await ctx.close()
  })
})

describe('System Update page with an update available (API answers are stubbed)', () => {
  // A dev run cannot update itself, so the real server only shows the "off" state (covered by the journey).
  // Here the member endpoints /update* are stubbed to show the other states; the administrator password is the real one.
  test.each(LOCALES)('a member sees the version, installs, and the settings need the administrator password (%s)', async (locale) => {
    const { ctx, page: p } = await page(locale === 'en' ? 'en-US' : locale === 'zh-Hans' ? 'zh-CN' : 'zh-TW', 'dark')
    // The page treats a different running version as "installed, reload", so the stub reports the version this build really is.
    const current = ((await (await fetch(server.url + '/api/v1/health')).json()) as { version: string }).version
    const status = {
      enabled: true,
      phase: 'idle',
      current_version: current,
      available: { version: '0.4.0', notes_url: 'https://example.test/notes', size: 12_345_678 },
      last_checked_at: new Date().toISOString(),
      last_error: null,
      settings: { mode: 'manual', window: '03:00-05:00', channel: 'stable', check_interval_hours: 6 },
      started_by: null,
      last_installed_by: null,
      last_installed_at: null,
      busy_transfers: 0,
    }
    const installs: unknown[] = []
    const saves: { password: string | undefined; body: unknown }[] = []
    await p.route('**/api/v1/update**', async (route) => {
      const req = route.request()
      if (req.method() === 'POST' && req.url().endsWith('/install')) {
        installs.push(req.postDataJSON())
        status.phase = 'downloading'
      }
      if (req.method() === 'PUT') {
        saves.push({ password: req.headers()['x-admin-password'], body: req.postDataJSON() })
        Object.assign(status.settings, req.postDataJSON())
      }
      await route.fulfill({ json: { data: status } })
    })

    await p.goto(server.url + '/register')
    await p.getByRole('textbox').first().fill(`Member ${locale}`)
    await p.locator('input[type=email]').fill(`member-${locale}@example.test`)
    await p.locator('input[type=password]').fill(USER_PASSWORD)
    await p.locator('form button[type=submit]').click()
    await p.getByText(t(locale, 'files.empty.title')).waitFor()
    // The entry is in the navigation for every member, and the Administration page does not hold the update any more.
    await p.getByRole('link', { name: t(locale, 'nav.update') }).first().click()
    await p.getByRole('heading', { name: t(locale, 'up.title') }).waitFor()
    await p.getByRole('heading', { name: t(locale, 'up.avail', { v: '0.4.0' }) }).waitFor()
    await p.getByText(t(locale, 'up.avail_x', { v: current })).waitFor()
    await shot(p, `update-available-${locale}`)

    // Settings are read-only until the administrator password is entered.
    await p.getByText(t(locale, 'up.locked')).waitFor()
    expect(await p.getByRole('button', { name: t(locale, 'up.auto'), exact: true }).count()).toBe(0)
    await p.getByRole('button', { name: t(locale, 'up.unlock') }).click()
    await p.getByRole('textbox', { name: t(locale, 'pw.title') }).fill(ADMIN_PASSWORD)
    await p.getByRole('button', { name: t(locale, 'pw.go'), exact: true }).click()
    await p.getByRole('button', { name: t(locale, 'up.auto'), exact: true }).click()
    await p.getByText(t(locale, 'up.saved')).waitFor()
    expect(saves).toEqual([{ password: ADMIN_PASSWORD, body: { mode: 'auto' } }])

    // Install needs no password: confirm, then the page follows the install.
    await p.getByRole('button', { name: t(locale, 'up.install'), exact: true }).click()
    await p.getByRole('button', { name: t(locale, 'up.install_short'), exact: true }).click()
    await p.getByRole('heading', { name: t(locale, 'up.working', { v: '0.4.0' }) }).waitFor()
    expect(installs).toEqual([{ force: false }])
    await ctx.close()
  })
})
