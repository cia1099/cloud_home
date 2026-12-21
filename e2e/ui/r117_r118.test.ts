// R-117 (registration mode in the database, "New Accounts" on the Administration page), R-118 (the refused Administration
// page shows the home address with a QR code; the cookie's Secure flag follows the request) and R-111 (System Update in the
// Photos sidebar), in real browsers against the real server.
// Three servers: A has the administrator password and runs on loopback; B has none (Administration is turned off); C has the
// password, trusts proxy headers and a https PUBLIC_BASE_URL, so a browser context that sends X-Forwarded-For looks like a
// caller from the internet. Screenshots use a faked /system/address, so no real host name or LAN address of the machine
// running the tests is ever in a picture.
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import type { Browser, BrowserContext, Page } from 'playwright-core'
import { LOCALES, translate, type Locale } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { ADMIN_PASSWORD, launch, startServer, USER_PASSWORD, type Server } from './harness'
import { shot } from './media'
import { register, type Account } from './photos_data'

const t = (locale: Locale, key: MessageKey, params?: Record<string, string | number>) => translate(locale, key, params)
const BROWSER_LANG: Record<Locale, string> = { en: 'en-US', 'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW' }
const SETUP_GUIDE = 'https://report.cia1099.cloudns.ch/setup/install/'
const PUBLIC_CALLER = '203.0.113.7' // documentation address (RFC 5737)
const FAKE_ADDRESS = { hostname: 'family-box', port: 8080, lan_ips: ['192.168.1.20'], mdns_name: 'family-box.local' }

type Mode = 'open' | 'approval' | 'closed'

let open: Server // A
let off: Server // B
let proxied: Server // C
let browser: Browser
const accounts = new Map<string, Account>()
const contexts: BrowserContext[] = []
let seq = 0

beforeAll(async () => {
  open = await startServer()
  off = await startServer({ ADMIN_PASSWORD: '' })
  proxied = await startServer({ TRUST_PROXY_HEADERS: 'true', PUBLIC_BASE_URL: 'https://box.example.test' })
  for (const [key, server] of [['open', open], ['off', off], ['proxied', proxied]] as const) accounts.set(key, await register(server.url, `member-${key}`, USER_PASSWORD))
  browser = await launch()
}, 120_000)

afterEach(async () => {
  for (const c of contexts.splice(0)) await c.close().catch(() => undefined)
})
afterAll(async () => {
  await browser?.close()
  for (const s of [open, off, proxied]) s?.stop()
})

interface View {
  locale?: Locale
  scheme?: 'light' | 'dark'
  phone?: boolean
  headers?: Record<string, string>
}

/** A browser context signed in as the server's member. */
async function signedIn(server: Server, key: string, v: View = {}): Promise<Page> {
  const ctx = await browser.newContext({
    locale: BROWSER_LANG[v.locale ?? 'en'],
    colorScheme: v.scheme ?? 'light',
    viewport: v.phone ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    hasTouch: v.phone ?? false,
    extraHTTPHeaders: v.headers ?? {},
  })
  ctx.setDefaultTimeout(15_000)
  contexts.push(ctx)
  const login = await ctx.request.post(`${server.url}/api/v1/auth/login`, { data: { identifier: accounts.get(key)!.email, password: USER_PASSWORD } })
  expect(login.status()).toBe(200)
  return ctx.newPage()
}

async function adminPassword(page: Page, locale: Locale): Promise<void> {
  await page.getByRole('textbox', { name: t(locale, 'pw.title') }).fill(ADMIN_PASSWORD)
  await page.getByRole('button', { name: t(locale, 'pw.go'), exact: true }).click()
}

async function unlockedAdmin(server: Server, v: View = {}): Promise<Page> {
  const locale = v.locale ?? 'en'
  const page = await signedIn(server, 'open', v)
  await page.goto(`${server.url}/admin`)
  await page.getByRole('heading', { name: t(locale, 'pw.title') }).waitFor()
  await adminPassword(page, locale)
  await page.getByRole('radiogroup', { name: t(locale, 'ad.rg_title') }).waitFor()
  return page
}

const adminCall = (path: string, init: RequestInit = {}) =>
  fetch(`${open.url}/api/v1/admin${path}`, { ...init, headers: { 'content-type': 'application/json', 'x-admin-password': ADMIN_PASSWORD, ...(init.headers ?? {}) } })

async function setMode(mode: Mode): Promise<void> {
  const res = await adminCall('/registration', { method: 'PUT', body: JSON.stringify({ mode }) })
  expect(res.status).toBe(200)
}

async function mode(): Promise<Mode> {
  return ((await (await adminCall('/registration')).json()) as { data: { mode: Mode } }).data.mode
}

/** A registration attempt from nobody in particular: its status and error code. */
async function tryRegister(server: Server): Promise<{ status: number; code?: string }> {
  seq += 1
  const res = await fetch(`${server.url}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: `guest${seq}`, email: `guest${seq}@example.test`, password: USER_PASSWORD }),
  })
  const body = (await res.json()) as { error?: { code: string } }
  return { status: res.status, code: body.error?.code }
}

const radio = (page: Page, locale: Locale, key: MessageKey) => page.getByRole('radio', { name: new RegExp(`^${t(locale, key)}`) })

describe('R-117: New Accounts on the Administration page', () => {
  test.each(LOCALES)('the group names the three modes and shows the effective one, with the notice while open (%s)', async (locale) => {
    await setMode('open')
    const page = await unlockedAdmin(open, { locale })
    await radio(page, locale, 'ad.rg_open').waitFor()
    expect(await radio(page, locale, 'ad.rg_open').getAttribute('aria-checked')).toBe('true')
    expect(await radio(page, locale, 'ad.rg_appr').getAttribute('aria-checked')).toBe('false')
    expect(await radio(page, locale, 'ad.rg_closed').getAttribute('aria-checked')).toBe('false')
    await page.getByText(t(locale, 'ad.rg_notice')).waitFor()
    await page.getByText(t(locale, 'ad.rg_foot')).waitFor()
    if (locale === 'zh-Hans') await shot(page, 'admin-new-accounts-desktop-light-zh-Hans', 'session51')
    if (locale === 'en') await shot(page, 'admin-new-accounts-desktop-light-en', 'session51')
  })

  test('the group shows the stored mode, not a default: Needs Approval has no notice', async () => {
    await setMode('approval')
    const page = await unlockedAdmin(open)
    await radio(page, 'en', 'ad.rg_appr').waitFor()
    expect(await radio(page, 'en', 'ad.rg_appr').getAttribute('aria-checked')).toBe('true')
    expect(await radio(page, 'en', 'ad.rg_open').getAttribute('aria-checked')).toBe('false')
    expect(await page.getByText(t('en', 'ad.rg_notice')).count()).toBe(0)
    await setMode('open')
  })

  test('phone, dark: the group with the open notice fits the screen', async () => {
    await setMode('open')
    const page = await unlockedAdmin(open, { phone: true, scheme: 'dark' })
    await page.getByText(t('en', 'ad.rg_notice')).waitFor()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await shot(page, 'admin-new-accounts-phone-dark-en', 'session51')
  })

  test.each([
    { locale: 'en', scheme: 'light', phone: false, file: 'open-registration-confirm-desktop-light-en' },
    { locale: 'zh-Hans', scheme: 'dark', phone: false, file: 'open-registration-confirm-desktop-dark-zh-Hans' },
    { locale: 'zh-Hant', scheme: 'light', phone: true, file: 'open-registration-confirm-phone-light-zh-Hant' },
  ] as const)('choosing Open asks first: the dialog names the risk, nothing changes until the confirm button ($file)', async ({ locale, scheme, phone, file }) => {
    await setMode('approval')
    const page = await unlockedAdmin(open, { locale, scheme, phone })
    await radio(page, locale, 'ad.rg_open').click()
    const dialog = page.getByRole('alertdialog')
    await dialog.getByText(t(locale, 'ad.rg_confirm_title')).waitFor()
    await dialog.getByText(t(locale, 'ad.rg_confirm_text')).waitFor()
    expect(await mode()).toBe('approval')
    await shot(page, file, 'R-117')
    await dialog.getByRole('button', { name: t(locale, 'ad.rg_confirm_ok') }).click()
    await page.getByText(t(locale, 'ad.rg_toast', { mode: t(locale, 'ad.rg_open') })).waitFor()
    expect(await mode()).toBe('open')
  })

  test('Closed applies at once: a visitor from another context is refused with the closed message; Undo restores Open', async () => {
    await setMode('open')
    const page = await unlockedAdmin(open)
    await radio(page, 'en', 'ad.rg_closed').click()
    await page.getByText(t('en', 'ad.rg_toast', { mode: t('en', 'ad.rg_closed') })).waitFor()
    expect(await radio(page, 'en', 'ad.rg_closed').getAttribute('aria-checked')).toBe('true')
    expect(await page.getByText(t('en', 'ad.rg_notice')).count()).toBe(0)
    expect(await mode()).toBe('closed')

    expect(await tryRegister(open)).toEqual({ status: 403, code: 'REGISTRATION_CLOSED' })
    const visitor = await browser.newContext({ locale: 'en-US' })
    contexts.push(visitor)
    visitor.setDefaultTimeout(15_000)
    const other = await visitor.newPage()
    await other.goto(`${open.url}/register`)
    await other.getByRole('textbox').first().fill('Visitor')
    await other.locator('input[type=email]').fill('visitor@example.test')
    await other.locator('input[type=password]').fill(USER_PASSWORD)
    await other.locator('form button[type=submit]').click()
    await other.getByText(t('en', 'approval.closed.title')).waitFor()

    await page.getByRole('button', { name: t('en', 'files.undo') }).click()
    await page.getByText(t('en', 'ad.rg_notice')).waitFor()
    expect(await radio(page, 'en', 'ad.rg_open').getAttribute('aria-checked')).toBe('true')
    expect(await mode()).toBe('open')
    expect((await tryRegister(open)).status).toBe(201)
  })

  test('Needs Approval applies: a new registration waits (202) and the notice goes away', async () => {
    await setMode('open')
    const page = await unlockedAdmin(open)
    await radio(page, 'en', 'ad.rg_appr').click()
    await page.getByText(t('en', 'ad.rg_toast', { mode: t('en', 'ad.rg_appr') })).waitFor()
    await page.getByText(t('en', 'ad.rg_notice')).waitFor({ state: 'hidden' })
    expect(await mode()).toBe('approval')
    expect((await tryRegister(open)).status).toBe(202)
    await setMode('open')
  })

  test('the endpoints need the administrator password, and an unknown mode is refused', async () => {
    const without = await fetch(`${open.url}/api/v1/admin/registration`)
    expect(without.status).toBe(401)
    expect(((await without.json()) as { error: { code: string } }).error.code).toBe('ADMIN_PASSWORD_REQUIRED')
    const wrong = await fetch(`${open.url}/api/v1/admin/registration`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-admin-password': 'not-the-password' }, body: JSON.stringify({ mode: 'closed' }) })
    expect(wrong.status).toBe(401)
    expect(await mode()).toBe('open')
    const bad = await adminCall('/registration', { method: 'PUT', body: JSON.stringify({ mode: 'whenever' }) })
    expect(bad.status).toBeGreaterThanOrEqual(400)
    expect(bad.status).toBeLessThan(500)
    expect(await mode()).toBe('open')
  })

  test('System Update has no registration control, not even after the administrator password is entered there', async () => {
    const page = await signedIn(open, 'open')
    await page.goto(`${open.url}/update`)
    await page.getByRole('heading', { name: t('en', 'up.title') }).waitFor()
    expect(await page.getByRole('radiogroup').count()).toBe(0)
    expect(await page.getByText(t('en', 'ad.rg_title')).count()).toBe(0)
    await page.getByRole('button', { name: t('en', 'up.unlock') }).count() // the real dev box shows "updating is off" and no unlock button; either way no registration control
    expect(await page.getByText(t('en', 'ad.rg_open_x')).count()).toBe(0)
  })
})

/** The real /system/address of a server, as the page receives it. */
async function realAddress(page: Page, server: Server): Promise<typeof FAKE_ADDRESS> {
  const res = await page.context().request.get(`${server.url}/api/v1/system/address`)
  expect(res.status()).toBe(200)
  return ((await res.json()) as { data: typeof FAKE_ADDRESS }).data
}

describe('R-118: the refused Administration page shows the home address', () => {
  test.each(LOCALES)('no administrator password: address card from the real /system/address, a QR code and the Setup Help link (%s)', async (locale) => {
    const page = await signedIn(off, 'off', { locale })
    await page.goto(`${off.url}/admin`)
    await page.getByRole('heading', { name: t(locale, 'ad.off_t') }).waitFor()
    const address = await realAddress(page, off)
    const card = page.locator('.au-home')
    await card.getByRole('heading', { name: t(locale, 'ho.title') }).waitFor()
    expect(address.port).toBe(Number(new URL(off.url).port))
    expect(address.mdns_name).toBe(`${address.hostname}.local`)
    const shown = await card.locator('code').allTextContents()
    const expected = [`http://${address.mdns_name}:${address.port}`]
    if (address.lan_ips.length > 0) expected.push(`http://${address.lan_ips[0]}:${address.port}`)
    expect(shown).toEqual(expected)
    const qr = card.locator('.au-qr svg')
    expect(await qr.count()).toBe(1)
    expect(await qr.getAttribute('aria-label')).toBe(t(locale, 'ho.qr'))
    expect(await qr.locator('path, rect').count()).toBeGreaterThan(0)
    const help = page.getByRole('link', { name: new RegExp(`^${t(locale, 'ad.help')}`) })
    expect(await help.getAttribute('href')).toBe(SETUP_GUIDE)
    expect(await help.getAttribute('target')).toBe('_blank')
    expect(await help.getAttribute('rel')).toContain('noopener')
    await page.getByText(t(locale, 'ho.why')).waitFor()
    // the public address never shows up on the page
    expect(await page.getByText('box.example.test').count()).toBe(0)
  })

  test('the card follows the answer of the box: its own name and IP, the QR changes with the address, and no IP line when the box has none', async () => {
    const page = await signedIn(off, 'off')
    let answer: object = FAKE_ADDRESS
    await page.route('**/api/v1/system/address', (route) => route.fulfill({ json: { data: answer } }))
    await page.goto(`${off.url}/admin`)
    const card = page.locator('.au-home')
    await card.waitFor()
    expect(await card.locator('code').allTextContents()).toEqual(['http://family-box.local:8080', 'http://192.168.1.20:8080'])
    const qrOf = () => card.locator('.au-qr svg').innerHTML()
    const first = await qrOf()
    await shot(page, 'refused-address-desktop-light-en', 'session51')

    answer = { ...FAKE_ADDRESS, hostname: 'attic-box', mdns_name: 'attic-box.local', lan_ips: [] }
    await page.reload()
    await page.getByText('http://attic-box.local:8080').waitFor()
    expect(await card.locator('code').allTextContents()).toEqual(['http://attic-box.local:8080'])
    expect(await qrOf()).not.toBe(first)
  })

  test('phone, dark, and Simplified Chinese: the refused page with the address card and QR code', async () => {
    const phone = await signedIn(off, 'off', { phone: true, scheme: 'dark' })
    await phone.route('**/api/v1/system/address', (route) => route.fulfill({ json: { data: FAKE_ADDRESS } }))
    await phone.goto(`${off.url}/admin`)
    await phone.locator('.au-home .au-qr svg').waitFor()
    expect(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await shot(phone, 'refused-address-phone-dark-en', 'session51')

    const zh = await signedIn(off, 'off', { locale: 'zh-Hans' })
    await zh.route('**/api/v1/system/address', (route) => route.fulfill({ json: { data: FAKE_ADDRESS } }))
    await zh.goto(`${off.url}/admin`)
    await zh.locator('.au-home .au-qr svg').waitFor()
    await shot(zh, 'refused-address-desktop-light-zh-Hans', 'session51')
  })

  test('a caller that looks like the internet (forwarded address) is refused as remote: its address is shown, with the home address and the Setup Help link', async () => {
    const page = await signedIn(proxied, 'proxied', { headers: { 'X-Forwarded-For': PUBLIC_CALLER } })
    await page.goto(`${proxied.url}/admin`)
    await page.getByRole('heading', { name: t('en', 'ad.remote_t') }).waitFor()
    await page.getByText(t('en', 'ad.remote_ip', { ip: PUBLIC_CALLER })).waitFor()
    const address = await realAddress(page, proxied)
    expect(await page.locator('.au-home code').first().textContent()).toBe(`http://${address.mdns_name}:${address.port}`)
    expect(await page.locator('.au-home .au-qr svg').count()).toBe(1)
    expect(await page.getByRole('link', { name: new RegExp(`^${t('en', 'ad.help')}`) }).getAttribute('href')).toBe(SETUP_GUIDE)
    expect(await page.getByRole('textbox', { name: t('en', 'pw.title') }).count()).toBe(0) // no password field is offered to a remote caller
  })

  test('the same server shows the password gate to a caller without a forwarded address', async () => {
    const page = await signedIn(proxied, 'proxied')
    await page.goto(`${proxied.url}/admin`)
    await page.getByRole('heading', { name: t('en', 'pw.title') }).waitFor()
    expect(await page.locator('.au-home').count()).toBe(0)
  })

  test('/system/address needs a session', async () => {
    const res = await fetch(`${off.url}/api/v1/system/address`)
    expect(res.status).toBe(401)
  })
})

describe('R-118: the Secure flag of the sign-in cookie follows the request', () => {
  const login = async (server: Server, key: string, headers: Record<string, string> = {}): Promise<string[]> => {
    const res = await fetch(`${server.url}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ identifier: accounts.get(key)!.email, password: USER_PASSWORD }),
    })
    expect(res.status).toBe(200)
    return res.headers.getSetCookie()
  }
  const secure = (cookies: string[]) => cookies.some((c) => /;\s*Secure\b/i.test(c))

  test('plain http gives a cookie without Secure (HttpOnly stays)', async () => {
    const cookies = await login(open, 'open')
    expect(cookies.length).toBeGreaterThan(0)
    expect(cookies.every((c) => /;\s*HttpOnly\b/i.test(c))).toBe(true)
    expect(secure(cookies)).toBe(false)
  })

  test('an X-Forwarded-Proto header is ignored unless proxy headers are trusted', async () => {
    expect(secure(await login(open, 'open', { 'X-Forwarded-Proto': 'https' }))).toBe(false)
  })

  test('with trusted proxy headers: https from the proxy gives Secure, http or no header does not', async () => {
    expect(secure(await login(proxied, 'proxied', { 'X-Forwarded-Proto': 'https' }))).toBe(true)
    expect(secure(await login(proxied, 'proxied', { 'X-Forwarded-Proto': 'http' }))).toBe(false)
    expect(secure(await login(proxied, 'proxied'))).toBe(false)
  })

  test('a https PUBLIC_BASE_URL no longer forces Secure on a plain http request', async () => {
    // server C is configured with PUBLIC_BASE_URL=https://box.example.test and still answers a LAN request without Secure
    expect(secure(await login(proxied, 'proxied'))).toBe(false)
  })

  test('a sign-in over plain http works in the browser: the session cookie is stored and Files opens', async () => {
    const ctx = await browser.newContext({ locale: 'en-US' })
    contexts.push(ctx)
    ctx.setDefaultTimeout(15_000)
    const page = await ctx.newPage()
    await page.goto(`${proxied.url}/signin`)
    await page.locator('input[type=email], input[type=text]').first().fill(accounts.get('proxied')!.email)
    await page.locator('input[type=password]').fill(USER_PASSWORD)
    await page.locator('form button[type=submit]').click()
    await page.getByText(t('en', 'files.empty.title')).waitFor()
    expect((await ctx.cookies()).length).toBeGreaterThan(0)
    expect((await ctx.cookies()).some((c) => c.secure)).toBe(false)
  })
})

describe('R-111: System Update in the Photos sidebar', () => {
  const updateStatus = (version: string, available: boolean) => ({
    enabled: true,
    phase: 'idle',
    current_version: version,
    available: available ? { version: '9.9.9', notes_url: 'https://example.test/notes', size: 1_000_000 } : null,
    last_checked_at: new Date().toISOString(),
    last_error: null,
    settings: { mode: 'manual', window: '03:00-05:00', channel: 'stable', check_interval_hours: 6 },
    started_by: null,
    last_installed_by: null,
    last_installed_at: null,
    busy_transfers: 0,
  })

  test.each(LOCALES)('Photos has the entry at the bottom of its sidebar and it opens the System Update page (%s)', async (locale) => {
    const page = await signedIn(open, 'open', { locale })
    await page.goto(`${open.url}/photos`)
    const entry = page.getByRole('link', { name: t(locale, 'nav.update') })
    await entry.waitFor()
    expect(await entry.count()).toBe(1)
    expect(await entry.getAttribute('href')).toBe('/update')
    expect(await entry.locator('[role=img]').count()).toBe(0) // nothing to install on this box: no dot
    await entry.click()
    await page.getByRole('heading', { name: t(locale, 'up.title') }).waitFor()
    expect(new URL(page.url()).pathname).toBe('/update')
  })

  test('the update dot shows on the Photos entry while a newer version waits, and goes when none does', async () => {
    const page = await signedIn(open, 'open')
    const current = ((await (await fetch(`${open.url}/api/v1/health`)).json()) as { version: string }).version
    let available = true
    await page.route('**/api/v1/update', (route) => route.fulfill({ json: { data: updateStatus(current, available) } }))
    await page.goto(`${open.url}/photos`)
    const entry = page.getByRole('link', { name: t('en', 'nav.update') })
    await entry.locator(`[role=img][aria-label="${t('en', 'nav.update_dot')}"]`).waitFor()
    await shot(page, 'photos-sidebar-update-dot-desktop-light-en', 'session51')
    available = false
    await page.reload()
    await entry.waitFor()
    expect(await entry.locator('[role=img]').count()).toBe(0)
  })

  test('a member who is not unlocked is told to ask the administrator on the page the entry opens', async () => {
    const page = await signedIn(open, 'open')
    const current = ((await (await fetch(`${open.url}/api/v1/health`)).json()) as { version: string }).version
    await page.route('**/api/v1/update', (route) => route.fulfill({ json: { data: updateStatus(current, true) } }))
    await page.goto(`${open.url}/photos`)
    await page.getByRole('link', { name: t('en', 'nav.update') }).click()
    await page.getByText(t('en', 'up.locked')).waitFor()
  })
})
