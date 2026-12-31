// R-129 A first password for an account made with Google sign-in (design/app-spec.md section 8), against the real server:
// the account is created by a Google sign-in whose token the server verifies (google_stub.ts), and proves itself with
// another one. The chat proof is answered by the browser (chat_stub.ts): the box under test has no chat app.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import type { Browser, BrowserContext, Page } from 'playwright-core'
import type { Locale } from '../../ui/src/i18n/locale'
import { BROWSER_LANG, linkedApp, stubMe, t } from './chat_stub'
import { fakePopup, googleKeys, type Popup } from './google_stub'
import { launch, startServer, type Server } from './harness'
import { shot } from './media'
import { api } from './photos_data'

const PASSWORD = 'a-new-password-1'
const CODE = '123456'

let server: Server
let browser: Browser
let google: Awaited<ReturnType<typeof googleKeys>>
const contexts: BrowserContext[] = []

beforeAll(async () => {
  google = await googleKeys()
  server = await startServer(google.env)
  browser = await launch()
})
afterAll(async () => {
  for (const ctx of contexts) await ctx.close()
  await browser?.close()
  server?.stop()
  google?.stop()
})

interface View {
  locale?: Locale
  scheme?: 'light' | 'dark'
  phone?: boolean
}

interface Member {
  page: Page
  email: string
  /** What the next Google popups answer; by default the account's own Google sign-in. */
  popup: { answer: Popup; opened: number }
  /** Every `POST /me/password/first` the page sent. */
  sent: Record<string, string>[]
}

/** A new account without a password, signed in and on Settings. */
async function member(name: string, view: View = {}): Promise<Member> {
  const email = `${name}@example.test`
  const ctx = await browser.newContext({
    locale: BROWSER_LANG[view.locale ?? 'en'],
    colorScheme: view.scheme ?? 'light',
    viewport: view.phone ? { width: 390, height: 844 } : { width: 1280, height: 900 },
    hasTouch: view.phone ?? false,
  })
  contexts.push(ctx)
  ctx.setDefaultTimeout(10_000)
  await ctx.route((url) => url.hostname !== '127.0.0.1', (route) => route.abort())
  const own: Popup = async () => ({ token: await google.token(`sub-${name}`, email) })
  const popup = { answer: own, opened: 0 }
  await fakePopup(ctx, () => {
    popup.opened++
    return popup.answer()
  })
  const login = await ctx.request.post(`${server.url}/api/v1/auth/firebase/login`, { data: { id_token: await google.token(`sub-${name}`, email) } })
  expect(login.status()).toBe(200)
  // A proof counts only when its sign-in is later than the session, to the second.
  await Bun.sleep(1100)
  const page = await ctx.newPage()
  const sent: Record<string, string>[] = []
  page.on('request', (r) => {
    if (r.url().endsWith('/api/v1/me/password/first')) sent.push(r.postDataJSON() as Record<string, string>)
  })
  await page.goto(`${server.url}/settings`)
  return { page, email, popup, sent }
}

const setButton = (page: Page, locale: Locale) => page.getByRole('button', { name: t(locale, 'pwset.title'), exact: true })
const field = (page: Page, locale: Locale) => page.getByRole('dialog').getByLabel(t(locale, 'account.password.new'), { exact: true })
const button = (page: Page, name: string) => page.getByRole('dialog').getByRole('button', { name, exact: true })
const said = (page: Page, text: string) => page.getByRole('dialog').getByRole('alert').filter({ hasText: text }).waitFor()

const hasPassword = async (m: Member) => {
  const me = await m.page.context().request.get(`${server.url}/api/v1/auth/me`)
  return ((await me.json()) as { data: { has_password: boolean } }).data.has_password
}

/** The dialog is gone, the toast says so, and the row's button, now Change, has the focus. */
async function done(m: Member, locale: Locale): Promise<void> {
  await m.page.getByText(t(locale, 'pwset.done'), { exact: true }).waitFor()
  await m.page.getByRole('dialog').waitFor({ state: 'detached' })
  await m.page.waitForFunction((label) => document.activeElement?.textContent === label, t(locale, 'account.change'))
  expect(await setButton(m.page, locale).count()).toBe(0)
  expect(await m.page.getByText(t(locale, 'account.password.none')).count()).toBe(0)
  expect(await m.page.getByRole('button', { name: t(locale, 'methods.unlink'), exact: true }).isEnabled()).toBe(true)
  expect(await hasPassword(m)).toBe(true)
}

/** A visitor signs in with the email address and the new password. */
async function signsIn(email: string): Promise<void> {
  const ctx = await browser.newContext({ locale: 'en-US' })
  contexts.push(ctx)
  ctx.setDefaultTimeout(10_000)
  const page = await ctx.newPage()
  await page.goto(`${server.url}/signin`)
  await page.getByLabel(t('en', 'auth.identifier')).fill(email)
  await page.getByLabel(t('en', 'auth.password'), { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: t('en', 'auth.sign_in'), exact: true }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/signin'))
}

/** The chat of the account, answered by the browser. The right code sets the password with the server, by a Google proof. */
async function withChat(m: Member, sub: string): Promise<{ codes: number }> {
  const chat = { codes: 0 }
  await stubMe(m.page, [linkedApp('telegram')])
  await m.page.route('**/api/v1/me/password/first/code', (route) => {
    chat.codes++
    return route.fulfill({ status: 204 })
  })
  await m.page.route('**/api/v1/me/password/first', async (route) => {
    const body = route.request().postDataJSON() as { new_password: string; code?: string }
    if (body.code === undefined) return route.continue()
    if (body.code !== CODE) return route.fulfill({ status: 400, json: { error: { code: 'BAD_REQUEST', message: 'wrong code' } } })
    await route.fulfill({ response: await route.fetch({ postData: { new_password: body.new_password, id_token: await google.token(sub, m.email) } }) })
  })
  return chat
}

describe.each([
  ['en', { scheme: 'light' }],
  ['zh-Hans', { scheme: 'dark', phone: true }],
  ['zh-Hant', { scheme: 'light', phone: true }],
] as const)('the Google proof (%s)', (locale, view) => {
  test('length first, a blocked, closed and foreign popup, then the password is set and signs in', async () => {
    const m = await member(`google-${locale.toLowerCase()}`, { locale, ...view })
    const { page } = m
    const own = m.popup.answer
    await page.getByText(t(locale, 'account.password.none')).waitFor()
    await setButton(page, locale).click()
    await field(page, locale).waitFor()
    expect(await field(page, locale).evaluate((el) => el === document.activeElement)).toBe(true)
    await page.getByRole('dialog').getByText(t(locale, 'pwset.text', { to: m.email })).waitFor()
    await shot(page, `${locale}-dialog`, 'R-129')

    const go = button(page, t(locale, 'oauth.continue_google'))
    await field(page, locale).fill('short')
    await go.click()
    await said(page, t(locale, 'account.password.short'))
    expect(m.popup.opened).toBe(0)

    await field(page, locale).fill(PASSWORD)
    m.popup.answer = async () => ({ code: 'auth/popup-blocked' })
    await go.click()
    await said(page, t(locale, 'oauth.err.popup_blocked'))
    m.popup.answer = async () => ({ code: 'auth/popup-closed-by-user' })
    await go.click()
    await page.getByRole('dialog').getByRole('alert').filter({ hasText: /./ }).waitFor({ state: 'detached' })
    expect(m.sent).toEqual([])

    // Another Google account: the server says so, and the password stays typed.
    m.popup.answer = async () => ({ token: await google.token('somebody-else', 'else@example.test') })
    await go.click()
    await said(page, t(locale, 'error.GOOGLE_ACCOUNT_MISMATCH'))
    await shot(page, `${locale}-mismatch`, 'R-129')
    expect(await field(page, locale).inputValue()).toBe(PASSWORD)
    expect(await hasPassword(m)).toBe(false)

    m.popup.answer = own
    await go.click()
    await done(m, locale)
    await shot(page, `${locale}-done`, 'R-129')
    await signsIn(m.email)
  })
})

describe('the chat proof', () => {
  test('five wrong codes lock the field; a new code and the right one set the password', async () => {
    const m = await member('chat', { phone: true })
    const chat = await withChat(m, 'sub-chat')
    const { page } = m
    await setButton(page, 'en').click()
    await field(page, 'en').fill(PASSWORD)
    await button(page, t('en', 'pwset.use_chat')).click()
    const code = page.getByRole('dialog').getByLabel(t('en', 'account.code.label'))
    await code.waitFor()
    await page.getByRole('dialog').getByRole('heading', { name: t('en', 'methods.reauth.title') }).waitFor()
    await page.getByRole('dialog').getByText(t('en', 'pwset.code_sent')).waitFor()
    expect(await code.evaluate((el) => el === document.activeElement)).toBe(true)
    const go = button(page, t('en', 'pwset.title'))
    expect(await go.isDisabled()).toBe(true)

    // Back to Google and here again keeps the password.
    await button(page, t('en', 'pwset.use_google')).click()
    expect(await field(page, 'en').inputValue()).toBe(PASSWORD)
    await button(page, t('en', 'pwset.use_chat')).click()

    for (let tries = 1; tries <= 5; tries++) {
      await code.fill('000000')
      await go.click()
      await said(page, t('en', tries < 5 ? 'account.code.wrong' : 'pwset.code_used_up'))
      if (tries === 1) {
        await page.waitForFunction(() => {
          const input = document.activeElement as HTMLInputElement
          return input.selectionStart === 0 && input.selectionEnd === 6
        })
        await shot(page, 'wrong-code', 'R-129')
      }
    }
    expect(await code.isDisabled()).toBe(true)
    expect(await go.isDisabled()).toBe(true)
    await shot(page, 'code-used-up', 'R-129')

    await page.clock.install()
    await page.clock.fastForward(61_000)
    await button(page, t('en', 'account.code.resend')).click()
    await code.and(page.locator(':enabled')).waitFor()
    expect(await code.inputValue()).toBe('')
    expect(chat.codes).toBe(3)
    await code.fill(CODE)
    await go.click()
    await done(m, 'en')
    await signsIn(m.email)
  })

  test('without Google on the box the dialog offers the chat only', async () => {
    const m = await member('chatonly', { scheme: 'dark' })
    await withChat(m, 'sub-chatonly')
    await m.page.route('**/api/v1/auth/providers', (r) => r.fulfill({ json: { data: { status: 'available', providers: [] } } }))
    await setButton(m.page, 'en').click()
    await field(m.page, 'en').fill(PASSWORD)
    expect(await button(m.page, t('en', 'oauth.continue_google')).count()).toBe(0)
    await shot(m.page, 'chat-only', 'R-129')
    await button(m.page, t('en', 'account.code.send')).click()
    await m.page.getByRole('dialog').getByLabel(t('en', 'account.code.label')).fill(CODE)
    await button(m.page, t('en', 'pwset.title')).click()
    await done(m, 'en')
  })

  test('with neither proof the dialog says so', async () => {
    const m = await member('neither')
    await stubMe(m.page, [])
    await m.page.route('**/api/v1/auth/providers', (r) => r.fulfill({ json: { data: { status: 'available', providers: [] } } }))
    await setButton(m.page, 'en').click()
    await m.page.getByRole('dialog').getByText(t('en', 'pwset.no_way')).waitFor()
    expect(await m.page.getByRole('dialog').locator('input').count()).toBe(0)
    await button(m.page, t('en', 'share.done')).click()
    await m.page.getByRole('dialog').waitFor({ state: 'detached' })
  })
})

describe('cancel', () => {
  test('Cancel and Esc set nothing, also while the Google window is open', async () => {
    const m = await member('cancel')
    const { page } = m
    const own = m.popup.answer
    await setButton(page, 'en').click()
    await field(page, 'en').fill(PASSWORD)
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({ state: 'detached' })

    const googleWindow = Promise.withResolvers<void>()
    m.popup.answer = async () => {
      await googleWindow.promise
      return own()
    }
    await setButton(page, 'en').click()
    await field(page, 'en').fill(PASSWORD)
    await button(page, t('en', 'oauth.continue_google')).click()
    expect(await field(page, 'en').isDisabled()).toBe(true)
    await button(page, t('en', 'files.cancel')).click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    googleWindow.resolve()
    await Bun.sleep(500)
    expect(m.sent).toEqual([])
    expect(await hasPassword(m)).toBe(false)
  })

  test('a password set elsewhere in the meantime closes the dialog and shows Change', async () => {
    const m = await member('taken')
    await setButton(m.page, 'en').click()
    await field(m.page, 'en').fill(PASSWORD)
    const token = (await m.page.context().cookies()).find((c) => c.name === 'auth_token')!.value
    const other = await api(server.url, '/me/password/first', {
      method: 'POST',
      token,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ new_password: PASSWORD, id_token: await google.token('sub-taken', m.email) }),
    })
    expect(other.status).toBe(200)
    await button(m.page, t('en', 'oauth.continue_google')).click()
    await m.page.getByText(t('en', 'error.PASSWORD_ALREADY_SET')).waitFor()
    await m.page.getByRole('dialog').waitFor({ state: 'detached' })
    await m.page.getByRole('button', { name: t('en', 'account.change'), exact: true }).last().waitFor()
  })
})
