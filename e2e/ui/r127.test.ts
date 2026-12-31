// R-127 Settings in a new order (design/app-spec.md section 8), Video and Audio on its own page, and closing
// Add to Album keeps the photo selection (Photos and the map).
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import type { Browser, BrowserContextOptions, Locator, Page } from 'playwright-core'
import { translate, type Locale } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { FAKE_SDK } from './fake_maps'
import { ENGINES, launch, startServer, USER_PASSWORD, type Engine, type Server } from './harness'
import { shot } from './media'
import { api, baseJpegs, register, upload, withExifGps, type Account } from './photos_data'

const t = (key: MessageKey, locale: Locale = 'en') => translate(locale, key)

let server: Server
let alice: Account
const browsers = new Map<Engine, Browser>()

beforeAll(async () => {
  server = await startServer({ MAPS_GOOGLE_API_KEY: 'FAKE_BROWSER_KEY' })
  for (const engine of ENGINES) browsers.set(engine, await launch(engine))
  const bases = await baseJpegs(browsers.get('chromium')!)
  alice = await register(server.url, 'alice', USER_PASSWORD)
  for (let i = 0; i < 3; i++) await upload(server.url, alice, `p${i}.jpg`, withExifGps(bases[i], `2024:05:0${i + 1} 10:00:00`, 48.6 + i / 100, 2.3), 'image/jpeg')
  const album = await api(server.url, '/photos/albums', { method: 'POST', token: alice.token, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Picks' }) })
  expect(album.ok).toBe(true)
  // GPS is read in the background after the upload.
  for (let tries = 0; ; tries++) {
    const r = await api(server.url, '/photos/map', { token: alice.token })
    if (((await r.json()) as { data: { points: unknown[] } }).data.points.length === 3) break
    if (tries > 100) throw new Error('GPS not read')
    await Bun.sleep(100)
  }
}, 120_000)

afterAll(async () => {
  for (const browser of browsers.values()) await browser.close()
  server?.stop()
})

/** WebKit on a locked screen delivers the mouse to the wrong place, so there the event is dispatched. */
const press = (engine: Engine, target: Locator) => (engine === 'webkit' ? target.dispatchEvent('click') : target.click())

async function open(engine: Engine, width: number, path: string, options: BrowserContextOptions = {}): Promise<Page> {
  const ctx = await browsers.get(engine)!.newContext({ locale: 'en-US', viewport: { width, height: 800 }, ...options })
  ctx.setDefaultTimeout(10_000)
  await ctx.route(
    (url) => !url.href.startsWith(server.url),
    (route) => (route.request().url().startsWith('https://maps.googleapis.com/') ? route.fulfill({ contentType: 'application/javascript', body: FAKE_SDK }) : route.abort()),
  )
  expect((await ctx.request.post(server.url + '/api/v1/auth/login', { data: { identifier: alice.email, password: USER_PASSWORD } })).status()).toBe(200)
  const page = await ctx.newPage()
  await page.goto(server.url + path)
  return page
}

/** Group headings, and the rows that stand under none, as far as this screen shows them. */
const order = (page: Page) =>
  page
    .locator('.page .group-label, .page .cell-list > a.cell .lbl')
    .evaluateAll((elements) => elements.filter((element) => element.getClientRects().length > 0).map((element) => (element as HTMLElement).innerText))

const PHONE_ONLY: MessageKey[] = ['nav.storage', 'nav.system', 'nav.update', 'nav.admin']
const names = (locale: Locale, width: number) =>
  (['settings.profile', 'chat.security', 'ap.title', 'devices.title', 'account.methods', 'settings.language', 'settings.appearance', 'st.dl.title', 'st.photos', 'md.title', ...PHONE_ONLY, 'settings.account'] as MessageKey[])
    .filter((key) => width < 700 || !PHONE_ONLY.includes(key))
    .map((key) => t(key, locale))

describe.each([...ENGINES])('R-127 in %s', (engine) => {
  for (const width of [390, 800, 1280]) {
    for (const scheme of ['light', 'dark'] as const) {
      test(`${width} px ${scheme}: the order of Settings, and Video and Audio opens its own page and comes back`, async () => {
        const page = await open(engine, width, '/settings', { colorScheme: scheme })
        await page.locator('#photos .cell').first().waitFor()
        expect(await order(page)).toEqual(names('en', width))
        const methods = page.locator('section', { has: page.getByRole('heading', { name: t('account.methods') }) }).locator('.cell-list > .cell')
        expect(await methods.last().innerText()).toContain(t('auth.password'))
        await shot(page, `${engine}-${width}-${scheme}-settings`, 'R-127')

        const row = page.getByRole('link', { name: t('md.title') })
        await row.scrollIntoViewIfNeeded()
        await press(engine, row)
        await page.waitForURL(server.url + '/settings/media')
        const heading = page.getByRole('heading', { level: 1, name: t('md.title') })
        await page.getByText(t('md.formats')).waitFor()
        expect(await heading.evaluate((e) => e === document.activeElement)).toBe(true)
        expect(await page.title()).toBe(`${t('md.title')} – Cloud Home`)
        expect(await page.locator('.content').evaluate((e) => [e.scrollTop, e.scrollWidth - e.clientWidth])).toEqual([0, 0])
        if (width < 700) expect(await page.locator('.tabs a[aria-current]').innerText()).toBe(t('nav.settings'))
        await shot(page, `${engine}-${width}-${scheme}-media`, 'R-127')

        const back = page.locator('.content .chat-back')
        expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        await press(engine, back)
        await page.waitForURL(server.url + '/settings')
        await page.waitForFunction(() => document.title === 'Cloud Home')
        await page.goBack()
        await page.waitForURL(server.url + '/settings/media')
        await page.goBack()
        await page.waitForURL(server.url + '/settings')
        await page.context().close()
      }, 60_000)
    }
  }

  test('the media page answers its own address, in all three languages', async () => {
    for (const [browserLocale, locale] of [['en-US', 'en'], ['zh-CN', 'zh-Hans'], ['zh-TW', 'zh-Hant']] as const) {
      const page = await open(engine, 390, '/settings/media', { locale: browserLocale })
      await page.getByRole('heading', { level: 1, name: t('md.title', locale) }).waitFor()
      await page.getByText(t('md.formats', locale)).waitFor()
      expect(await page.locator('.content').evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
      await shot(page, `${engine}-390-media-${locale}`, 'R-127')
      await page.goto(server.url + '/settings')
      await page.locator('#photos .cell').first().waitFor()
      expect(await order(page)).toEqual(names(locale, 390))
      await page.context().close()
    }
  }, 90_000)

  /** Closes the picker in each of the three ways; the selection stays. Then adds, which clears it as before. */
  async function closeAndAdd(page: Page, selected: () => Promise<number>, addTo: Locator) {
    const count = await selected()
    expect(count).toBeGreaterThanOrEqual(2)
    const dialog = page.getByRole('dialog', { name: t('al.picker_title') })
    for (const close of [
      () => page.keyboard.press('Escape'),
      () => press(engine, dialog.getByRole('button', { name: t('files.cancel') })),
      // Outside the box of the dialog is its backdrop.
      () => (engine === 'webkit' ? dialog.dispatchEvent('mousedown') : page.mouse.click(5, 5)),
    ]) {
      await press(engine, addTo)
      await dialog.locator('.picker-row').first().waitFor()
      await close()
      await dialog.waitFor({ state: 'detached' })
      await page.waitForTimeout(300)
      expect(await selected()).toBe(count)
    }
    await press(engine, addTo)
    await press(engine, dialog.locator('.picker-row', { hasText: 'Picks' }))
    await dialog.waitFor({ state: 'detached' })
    await page.locator('.selbar').waitFor({ state: 'detached' })
    expect(await selected()).toBe(0)
  }

  for (const width of [390, 1280]) {
    test(`${width} px: closing Add to Album keeps the selection in Photos`, async () => {
      const page = await open(engine, width, '/photos')
      const tiles = page.locator('.ph')
      await tiles.first().waitFor()
      // A phone has no tick on a picture: it selects after "Select".
      if (width < 700) await press(engine, page.getByRole('button', { name: t('photos.select'), exact: true }))
      for (const i of [0, 1]) await press(engine, width < 700 ? tiles.nth(i) : tiles.nth(i).locator('.tk'))
      await page.locator('.ph[aria-selected=true]').nth(1).waitFor()
      const selected = () => page.locator('.ph[aria-selected=true]').count()
      await closeAndAdd(page, selected, page.getByRole('button', { name: t('al.add_to'), exact: true }))
      await page.context().close()
    }, 60_000)
  }

  test('390 px: closing Add to Album keeps the selection on the map', async () => {
    const page = await open(engine, 390, '/photos')
    await page.locator('.ph img.in').first().waitFor()
    await press(engine, page.getByRole('radio', { name: t('view.map'), exact: true }))
    const turnOn = page.getByRole('button', { name: t('map.turn_on'), exact: true })
    await turnOn.or(page.locator('.mp-pins .mp-pin').first()).first().waitFor()
    if (await turnOn.isVisible()) await press(engine, turnOn)
    await page.locator('.mp-pins .mp-pin').first().waitFor()
    await press(engine, page.locator('.sp-sheet').getByRole('button', { name: t('split.select_all'), exact: true }))
    await page.locator('.sp [aria-selected=true]').nth(1).waitFor()
    const selected = () => page.locator('.sp [aria-selected=true]').count()
    await closeAndAdd(page, selected, page.getByRole('button', { name: t('al.add_to'), exact: true }))
    await page.context().close()
  }, 60_000)
})
