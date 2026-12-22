// R-091 (member chat link + QR), R-092 (forgot password) and R-094 (devices and sessions) in a real Chromium
// against the real server.
//
// The real binary only talks to api.telegram.org, which a test must not reach. So the QR/connect screens run against the
// real server with `CHAT_PROVIDER=none` ("not set up") and, for the connected states, with the three `/me/chat` answers
// stubbed in the browser. The chat-delivered reset link, the new-device alert and the approval buttons are covered by the
// Rust HTTP tests with the fake chat provider (`cargo test`); here the reset link comes from the admin endpoint.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { renameSync } from 'node:fs'
import { join } from 'node:path'
import type { Browser, BrowserContext, Page } from 'playwright-core'
import { groupCode, qrPath } from '../../ui/src/chat/model'
import { LOCALES, translate, type Locale } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { ADMIN_PASSWORD, launch, startServer, USER_PASSWORD, type Server } from './harness'
import { MEDIA_DIR, shot } from './media'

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

const t = (key: MessageKey, params?: Record<string, string | number>, locale: Locale = 'en') => translate(locale, key, params)
const BROWSER_LANG: Record<Locale, string> = { en: 'en-US', 'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW' }
const DESKTOP = { width: 1280, height: 800 }
const PHONE = { width: 390, height: 844 }
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36'

let counter = 0
const uniq = (prefix: string) => `${prefix}${Date.now().toString(36)}${counter++}`

interface Opts {
  locale?: Locale
  scheme?: 'light' | 'dark'
  size?: { width: number; height: number }
  userAgent?: string
  video?: string
}

async function context(o: Opts = {}): Promise<BrowserContext> {
  const size = o.size ?? DESKTOP
  const ctx = await browser.newContext({
    locale: BROWSER_LANG[o.locale ?? 'en'],
    colorScheme: o.scheme ?? 'light',
    viewport: size,
    ...(o.userAgent ? { userAgent: o.userAgent } : {}),
    ...(o.video && MEDIA_DIR ? { recordVideo: { dir: join(server.dir, 'video-' + o.video), size } } : {}),
  })
  ctx.setDefaultTimeout(10_000)
  return ctx
}

const unwrap = async <T>(res: { ok(): boolean; status(): number; json(): Promise<{ data: T }> }): Promise<T> => {
  expect(res.ok(), `status ${res.status()}`).toBe(true)
  return (await res.json()).data
}

/** Registers through the API in this context (the cookies stay in the context) and returns the sign-in details. */
async function register(ctx: BrowserContext, name: string): Promise<{ email: string; id: string }> {
  const email = `${name.toLowerCase()}@example.test`
  const user = await unwrap<{ user: { id: string } }>(
    await ctx.request.post(server.url + '/api/v1/auth/register', { data: { username: name, password: USER_PASSWORD, email } }),
  )
  return { email, id: user.user.id }
}

async function signIn(ctx: BrowserContext, email: string, password = USER_PASSWORD): Promise<void> {
  await unwrap(await ctx.request.post(server.url + '/api/v1/auth/login', { data: { identifier: email, password } }))
}

async function resetPath(userId: string): Promise<string> {
  const res = await fetch(`${server.url}/api/v1/admin/users/${userId}/reset-link`, { method: 'POST', headers: { 'X-Admin-Password': ADMIN_PASSWORD } })
  expect(res.status).toBe(200)
  const { data } = (await res.json()) as { data: { url: string } }
  return new URL(data.url).pathname
}

// ---------------------------------------------------------------------------------------------------------------------
// R-091
// ---------------------------------------------------------------------------------------------------------------------

describe('Connect Telegram (R-091)', () => {
  test('without a chat provider the Settings cell and the page say the owner must set it up', async () => {
    const ctx = await context()
    await register(ctx, uniq('Off'))
    const page = await ctx.newPage()
    await page.goto(server.url + '/settings')
    await page.getByText(t('chat.cell_unset')).waitFor()
    await page.getByRole('link', { name: new RegExp(t('chat.title_generic')) }).click()
    await page.getByRole('heading', { name: t('chat.off_t') }).waitFor()
    expect(await page.locator('svg.qr').count()).toBe(0) // no code is shown when nothing could answer it
    await shot(page, 'e2e-off-desktop-light-en', 'R-091')
    await ctx.close()
  })

  interface Stub {
    linked: boolean
    codes: number
    deleted: number
    requests: string[]
  }
  /** Stubs the three `/me/chat` answers of a configured provider; every other request goes to the real server. */
  async function stubChat(page: Page, firstCodeMs = 600_000): Promise<Stub> {
    const stub: Stub = { linked: false, codes: 0, deleted: 0, requests: [] }
    page.on('request', (r) => stub.requests.push(r.url()))
    await page.route('**/api/v1/me/chat**', async (route) => {
      const req = route.request()
      const path = new URL(req.url()).pathname
      if (path.endsWith('/chat/link') && req.method() === 'POST') {
        stub.codes++
        return route.fulfill({
          json: {
            data: {
              provider: 'telegram',
              friend_link: null,
              bot_username: 'cloud_home_test_bot',
              code: `K7Q2M9X${stub.codes}`,
              link: `https://t.me/cloud_home_test_bot?start=K7Q2M9X${stub.codes}`,
              expires_at: new Date(Date.now() + (stub.codes === 1 ? firstCodeMs : 600_000)).toISOString(),
            },
          },
        })
      }
      if (req.method() === 'DELETE') {
        stub.deleted++
        stub.linked = false
        return route.fulfill({ json: { data: { ok: true } } })
      }
      return route.fulfill({
        json: { data: { provider: 'telegram', state: 'ok', stage: null, unreachable: false, bot_username: 'cloud_home_test_bot', agent_name: null, configured: true, linked: stub.linked, chat_name: stub.linked ? 'M***' : null, linked_at: stub.linked ? new Date().toISOString() : null } },
      })
    })
    return stub
  }

  for (const scheme of ['light', 'dark'] as const) {
    test(`desktop ${scheme}: the QR code carries the bot link, the code is copyable text, linking is noticed and Disconnect works`, async () => {
      const ctx = await context({ scheme })
      await register(ctx, uniq('Qr'))
      const page = await ctx.newPage()
      const stub = await stubChat(page)
      await page.goto(server.url + '/settings/chat')

      const qr = page.locator('svg.qr')
      await qr.waitFor()
      expect(await qr.getAttribute('aria-label')).toBe(t('chat.qr_alt'))
      const link = 'https://t.me/cloud_home_test_bot?start=K7Q2M9X1'
      expect(await qr.locator('path').getAttribute('d')).toBe(qrPath(link).d) // the picture encodes exactly this link
      expect(await page.getByRole('link', { name: t('chat.open') }).getAttribute('href')).toBe(link)
      await page.getByText('@cloud_home_test_bot').waitFor()
      await page.getByText(groupCode('K7Q2M9X1'), { exact: true }).waitFor()
      await page.getByText(t('chat.private_only')).waitFor()
      await shot(page, `e2e-qr-desktop-${scheme}-en`, 'R-091')

      // the QR is drawn in the browser: nothing but the server itself was asked, no QR image service
      expect(stub.requests.filter((u) => !u.startsWith(server.url))).toEqual([])

      // Start was tapped in the chat: the page notices without a reload
      stub.linked = true
      await page.getByText(t('chat.connected_toast', { provider: 'Telegram' })).waitFor({ timeout: 8000 })
      await page.getByText(t('chat.linked_t'), { exact: true }).waitFor()
      expect(await page.locator('svg.qr').count()).toBe(0)
      await shot(page, `e2e-linked-desktop-${scheme}-en`, 'R-091')

      await page.getByRole('button', { name: t('chat.disconnect'), exact: true }).click()
      await page.getByRole('button', { name: t('chat.disconnect'), exact: true }).last().click()
      await page.getByText(t('chat.disconnected_toast', { provider: 'Telegram' })).waitFor()
      await qr.waitFor() // back to a fresh code
      expect(stub.deleted).toBe(1)
      expect(stub.codes).toBe(2)
      await ctx.close()
    })
  }

  for (const scheme of ['light', 'dark'] as const) {
    test(`phone ${scheme}: Open Telegram first, the QR is for another device`, async () => {
      const ctx = await context({ scheme, size: PHONE })
      await register(ctx, uniq('QrPhone'))
      const page = await ctx.newPage()
      await stubChat(page)
      await page.goto(server.url + '/settings/chat')
      await page.getByRole('link', { name: t('chat.open') }).waitFor()
      expect(await page.locator('svg.qr').count()).toBe(0)
      await shot(page, `e2e-qr-phone-${scheme}-en`, 'R-091')
      await page.getByRole('button', { name: t('chat.show_qr') }).click()
      await page.locator('svg.qr').waitFor()
      await shot(page, `e2e-qr-shown-phone-${scheme}-en`, 'R-091')
      // nothing runs wider than the screen
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
      await ctx.close()
    })
  }

  test('an expired code dims the QR, hides the manual code and offers a new one', async () => {
    const ctx = await context()
    await register(ctx, uniq('Exp'))
    const page = await ctx.newPage()
    const stub = await stubChat(page, 1500)
    await page.goto(server.url + '/settings/chat')
    await page.locator('svg.qr').waitFor()
    await page.getByText(t('chat.expired_t')).waitFor({ timeout: 6000 })
    expect(await page.getByText('@cloud_home_test_bot').count()).toBe(0)
    await shot(page, 'e2e-expired-desktop-light-en', 'R-091')
    await page.getByRole('button', { name: t('chat.new_code') }).click()
    await page.getByText(t('chat.expired_t')).waitFor({ state: 'detached' })
    await page.getByText('@cloud_home_test_bot').waitFor()
    expect(stub.codes).toBe(2)
    await ctx.close()
  })

  for (const locale of LOCALES) {
    test(`the page is translated (${locale})`, async () => {
      const ctx = await context({ locale })
      await register(ctx, uniq('Tr'))
      const page = await ctx.newPage()
      await stubChat(page)
      await page.goto(server.url + '/settings/chat')
      await page.getByRole('heading', { name: t('chat.title', { provider: 'Telegram' }, locale) }).waitFor()
      await page.getByText(t('chat.step1', undefined, locale)).waitFor()
      await page.getByRole('link', { name: t('chat.open', undefined, locale) }).waitFor()
      if (locale !== 'en') await shot(page, `e2e-qr-desktop-light-${locale}`, 'R-091')
      await ctx.close()
    })
  }
})

// ---------------------------------------------------------------------------------------------------------------------
// R-092
// ---------------------------------------------------------------------------------------------------------------------

describe('Forgot password (R-092)', () => {
  test('the answer is the same for an existing, an unknown and a chat-less account, in the UI and in the API', async () => {
    const ctx = await context()
    const { email } = await register(ctx, uniq('Fg'))
    await ctx.clearCookies()
    const asked = async (identifier: string) => {
      const res = await fetch(server.url + '/api/v1/auth/forgot', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier }) })
      return { status: res.status, body: await res.text() }
    }
    const existing = await asked(email)
    const unknown = await asked('nobody-here@example.test')
    const phone = await asked('+8613800138000')
    expect(existing.status).toBe(200)
    expect(unknown).toEqual(existing)
    expect(phone).toEqual(existing)

    const page = await ctx.newPage()
    await page.goto(server.url + '/signin')
    await page.getByLabel(t('auth.identifier')).fill(email)
    await page.getByRole('link', { name: t('forgot.title') }).click()
    expect(await page.getByLabel(t('auth.identifier')).inputValue()).toBe(email) // carried over from the sign-in form
    await page.getByRole('button', { name: t('forgot.send') }).click()
    await page.getByRole('heading', { name: t('forgot.sent_t') }).waitFor()
    await page.getByText(t('forgot.sent_x')).waitFor()
    expect(await page.getByRole('button', { name: /Send again in/ }).isDisabled()).toBe(true)
    await ctx.close()

    const other = await context()
    const page2 = await other.newPage()
    await page2.goto(server.url + '/forgot')
    await page2.getByLabel(t('auth.identifier')).fill('nobody-at-all@example.test')
    await page2.getByRole('button', { name: t('forgot.send') }).click()
    await page2.getByRole('heading', { name: t('forgot.sent_t') }).waitFor() // an unknown account looks exactly the same
    await page2.getByText(t('forgot.sent_x')).waitFor()
    await other.close()
  })

  test('full flow: request, one-time link, new password, old sessions signed out, link dead afterwards', async () => {
    const name = uniq('Reset')
    const owner = await context()
    const { email, id } = await register(owner, name)
    const otherDevice = await context({ userAgent: IPHONE_UA })
    await signIn(otherDevice, email)
    const otherPage = await otherDevice.newPage()
    await otherPage.goto(server.url + '/files')
    await otherPage.getByText(t('files.empty.title')).waitFor() // signed in on a second device

    const recording = await context({ video: 'forgot', size: { width: 1100, height: 760 } })
    const page = await recording.newPage()
    await page.goto(server.url + '/signin')
    await shot(page, 'e2e-01-signin-forgot-link-en', 'R-092')
    await page.getByLabel(t('auth.identifier')).fill(email)
    await page.getByRole('link', { name: t('forgot.title') }).click()
    await page.getByRole('button', { name: t('forgot.send') }).click()
    await page.getByRole('heading', { name: t('forgot.sent_t') }).waitFor()
    await shot(page, 'e2e-02-forgot-sent-en', 'R-092')

    // this account has no chat: an administrator creates the one-time link and passes it on
    const path = await resetPath(id)
    await page.goto(server.url + path)
    await page.getByRole('heading', { name: t('reset.title') }).waitFor()
    expect(await page.locator('meta[name=referrer]').getAttribute('content')).toBe('no-referrer')

    await page.getByLabel(t('reset.new'), { exact: true }).fill('short')
    await page.getByLabel(t('reset.confirm'), { exact: true }).fill('different-pw-1')
    await page.getByRole('button', { name: t('reset.save') }).click()
    await page.getByText(t('reset.short')).waitFor() // validation first: nothing was sent, the link still works
    await shot(page, 'e2e-03-reset-validation-en', 'R-092')

    const newPassword = 'a-brand-new-password-9'
    await page.getByLabel(t('reset.new'), { exact: true }).fill(newPassword)
    await page.getByLabel(t('reset.confirm'), { exact: true }).fill('does-not-match-1')
    await page.getByRole('button', { name: t('reset.save') }).click()
    await page.getByText(t('reset.mismatch')).waitFor()
    await page.getByLabel(t('reset.confirm'), { exact: true }).fill(newPassword)
    await page.getByRole('button', { name: t('reset.save') }).click()
    await page.getByRole('heading', { name: t('reset.done_t') }).waitFor()
    await shot(page, 'e2e-04-reset-done-en', 'R-092')

    // every older session is gone, the old password no longer works, the new one does
    await otherPage.reload()
    await otherPage.getByRole('heading', { name: t('auth.sign_in.title') }).waitFor()
    await owner.request.get(server.url + '/api/v1/auth/me').then((r) => expect(r.status()).toBe(401))
    const old = await recording.request.post(server.url + '/api/v1/auth/login', { data: { identifier: email, password: USER_PASSWORD } })
    expect(old.status()).toBe(401)

    // the same link cannot be used twice
    await page.goto(server.url + path)
    await page.getByRole('heading', { name: t('reset.bad_t') }).waitFor()
    await shot(page, 'e2e-05-reset-used-en', 'R-092')
    await page.getByRole('link', { name: t('reset.request_new') }).click()
    await page.getByRole('heading', { name: t('forgot.title') }).waitFor()

    await page.goto(server.url + '/signin')
    await page.getByLabel(t('auth.identifier')).fill(email)
    await page.getByLabel(t('auth.password'), { exact: true }).fill(newPassword)
    await page.locator('form button[type=submit]').click()
    await page.getByText(t('files.empty.title')).waitFor()

    const video = page.video()
    await recording.close()
    if (video && MEDIA_DIR) renameSync(await video.path(), join(MEDIA_DIR, 'R-092', 'e2e-forgot-password-flow.webm'))
    await owner.close()
    await otherDevice.close()
  })

  test.each(LOCALES)('an unknown link says it is expired or used, never why (%s)', async (locale) => {
    const ctx = await context({ locale, size: PHONE, scheme: locale === 'en' ? 'dark' : 'light' })
    const page = await ctx.newPage()
    await page.goto(server.url + '/reset/' + 'x'.repeat(40))
    await page.getByRole('heading', { name: t('reset.bad_t', undefined, locale) }).waitFor()
    await page.getByRole('link', { name: t('reset.request_new', undefined, locale) }).waitFor()
    if (locale === 'en') await shot(page, 'e2e-reset-bad-phone-dark-en', 'R-092')
    await page.goto(server.url + '/forgot')
    await page.getByRole('heading', { name: t('forgot.title', undefined, locale) }).waitFor()
    await ctx.close()
  })

  test('a visitor who asks too often is told to wait (per-IP limit), and the limit is the only thing that changes the answer', async () => {
    let limited = 0
    for (let i = 0; i < 12 && !limited; i++) {
      const res = await fetch(server.url + '/api/v1/auth/forgot', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: `x${i}@example.test` }) })
      if (res.status === 429) limited = i + 1
      else expect(res.status).toBe(200)
    }
    expect(limited).toBeGreaterThan(0)

    const ctx = await context()
    const page = await ctx.newPage()
    await page.goto(server.url + '/forgot')
    await page.getByLabel(t('auth.identifier')).fill('someone@example.test')
    await page.getByRole('button', { name: t('forgot.send') }).click()
    await page.getByRole('alert').getByText(t('error.RATE_LIMITED')).waitFor()
    await ctx.close()
  })
})

// ---------------------------------------------------------------------------------------------------------------------
// R-094
// ---------------------------------------------------------------------------------------------------------------------

describe('Devices (R-094)', () => {
  const rows = (page: Page) => page.locator('.dev-row')
  const rowOf = (page: Page, text: string) => rows(page).filter({ hasText: text })

  test('lists every sign-in with this device marked; Sign Out ends one device, others stay', async () => {
    const name = uniq('Dev')
    const here = await context()
    const { email } = await register(here, name)
    const phone = await context({ userAgent: IPHONE_UA, size: PHONE })
    await signIn(phone, email)
    const android = await context({ userAgent: ANDROID_UA, size: PHONE })
    await signIn(android, email)
    const phonePage = await phone.newPage()
    await phonePage.goto(server.url + '/files')
    await phonePage.getByText(t('files.empty.title')).waitFor()
    const androidPage = await android.newPage()
    await androidPage.goto(server.url + '/files')
    await androidPage.getByText(t('files.empty.title')).waitFor()

    const page = await here.newPage()
    await page.goto(server.url + '/settings')
    await page.getByRole('link', { name: new RegExp(t('devices.title')) }).click()
    await page.getByRole('heading', { name: t('devices.title') }).waitFor()
    await rows(page).first().waitFor()
    expect(await rows(page).count()).toBe(3)
    expect(await page.locator('.dev-row .chip.acc').count()).toBe(1)
    expect(await rows(page).first().locator('.chip.acc').textContent()).toBe(t('devices.this')) // this device first, marked
    expect(await rows(page).first().getByRole('button').count()).toBe(0) // no Sign Out for the device you are using
    expect(await rows(page).getByRole('button', { name: t('devices.sign_out'), exact: true }).count()).toBe(2)
    await rowOf(page, 'Safari on iOS').waitFor()
    await rowOf(page, 'Safari on iOS').getByText(t('devices.new_chip')).waitFor() // a device this account never used is flagged
    expect(await rowOf(page, 'Chrome on Android').getByText(t('devices.not_you')).count()).toBe(1)
    await rowOf(page, 'Chrome on Android').waitFor()
    // Approve New Devices cannot be turned on without a chat: no lock-out
    expect(await page.getByRole('switch').isDisabled()).toBe(true)
    await page.getByText(t('devices.approve_need')).waitFor()
    await shot(page, 'e2e-devices-desktop-light-en', 'R-094')

    await rowOf(page, 'Safari on iOS').getByRole('button', { name: t('devices.sign_out'), exact: true }).click()
    await page.getByText(/^Signed out /).waitFor()
    await rowOf(page, 'Safari on iOS').waitFor({ state: 'detached' })
    expect(await rows(page).count()).toBe(2)

    // the signed-out device is rejected on its next request, the other one is untouched
    await phonePage.reload()
    await phonePage.getByRole('heading', { name: t('auth.sign_in.title') }).waitFor()
    expect((await phone.request.get(server.url + '/api/v1/auth/me')).status()).toBe(401)
    expect((await android.request.get(server.url + '/api/v1/auth/me')).status()).toBe(200)
    await androidPage.reload()
    await androidPage.getByText(t('files.empty.title')).waitFor()
    // it stays gone after a reload of the list
    await page.reload()
    await rows(page).first().waitFor()
    expect(await rows(page).count()).toBe(2)
    await Promise.all([here.close(), phone.close(), android.close()])
  })

  for (const scheme of ['light', 'dark'] as const) {
    test(`Sign Out Everywhere Else asks first, ends all other devices and keeps this one (${scheme}, phone width)`, async () => {
      const here = await context({ scheme, size: PHONE })
      const { email } = await register(here, uniq('All'))
      const others: BrowserContext[] = []
      for (const ua of [IPHONE_UA, ANDROID_UA]) {
        const c = await context({ userAgent: ua })
        await signIn(c, email)
        others.push(c)
      }
      const page = await here.newPage()
      await page.goto(server.url + '/settings/devices')
      await rows(page).first().waitFor()
      expect(await rows(page).count()).toBe(3)
      await shot(page, `e2e-devices-phone-${scheme}-en`, 'R-094')

      await page.getByRole('button', { name: t('devices.signout_others') }).click()
      await page.getByRole('heading', { name: t('devices.so_t.other', { n: 2 }) }).waitFor()
      await shot(page, `e2e-signout-others-confirm-phone-${scheme}-en`, 'R-094')
      // cancelling leaves everything as it was
      await page.getByRole('button', { name: /Cancel/ }).click()
      for (const c of others) expect((await c.request.get(server.url + '/api/v1/auth/me')).status()).toBe(200)

      await page.getByRole('button', { name: t('devices.signout_others') }).click()
      await page.getByRole('alertdialog').getByRole('button', { name: t('devices.sign_out'), exact: true }).click()
      await page.getByText(t('devices.so_all_toast.other', { n: 2 })).waitFor()
      expect(await rows(page).count()).toBe(1)
      expect(await page.getByRole('button', { name: t('devices.signout_others') }).count()).toBe(0)
      await shot(page, `e2e-signed-out-others-phone-${scheme}-en`, 'R-094')

      for (const c of others) expect((await c.request.get(server.url + '/api/v1/auth/me')).status()).toBe(401)
      expect((await here.request.get(server.url + '/api/v1/auth/me')).status()).toBe(200)
      await page.reload()
      await rows(page).first().waitFor()
      expect(await rows(page).count()).toBe(1)
      await Promise.all([here.close(), ...others.map((c) => c.close())])
    })
  }

  test('a user only ever sees and ends their own devices', async () => {
    const a = await context()
    const { email: emailA } = await register(a, uniq('IsoA'))
    const b = await context({ userAgent: IPHONE_UA })
    await register(b, uniq('IsoB'))
    const bSessions = await unwrap<{ items: { id: string }[] }>(await b.request.get(server.url + '/api/v1/me/sessions'))
    expect(bSessions.items.length).toBe(1)
    const aSessions = await unwrap<{ items: { id: string }[] }>(await a.request.get(server.url + '/api/v1/me/sessions'))
    expect(aSessions.items.map((s) => s.id)).not.toContain(bSessions.items[0]!.id)

    const guess = await a.request.delete(`${server.url}/api/v1/me/sessions/${bSessions.items[0]!.id}`)
    expect(guess.status()).toBe(404)
    expect((await b.request.get(server.url + '/api/v1/auth/me')).status()).toBe(200) // B was not signed out by A's guess
    expect((await a.request.post(server.url + '/api/v1/me/sessions/sign-out-others')).ok()).toBe(true)
    expect((await b.request.get(server.url + '/api/v1/auth/me')).status()).toBe(200)
    expect(emailA).toContain('@')
    await Promise.all([a.close(), b.close()])
  })

  test.each(LOCALES)('the Devices page is translated (%s)', async (locale) => {
    const ctx = await context({ locale })
    const { email } = await register(ctx, uniq('Loc'))
    const other = await context({ userAgent: IPHONE_UA })
    await signIn(other, email)
    const page = await ctx.newPage()
    await page.goto(server.url + '/settings/devices')
    await page.getByRole('heading', { name: t('devices.title', undefined, locale) }).waitFor()
    await page.getByText(t('devices.this', undefined, locale), { exact: true }).waitFor()
    await page.getByRole('button', { name: t('devices.signout_others', undefined, locale) }).waitFor()
    if (locale !== 'en') await shot(page, `e2e-devices-desktop-light-${locale}`, 'R-094')
    await Promise.all([ctx.close(), other.close()])
  })
})
