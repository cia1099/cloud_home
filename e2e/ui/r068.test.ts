// R-068 in a real browser: LINE as the box's chat provider. The real server runs with CHAT_PROVIDER=none, so the chat endpoints
// (GET /admin/chat, POST /admin/chat/check, POST /admin/chat/pairing, GET /me/chat, POST /me/chat/link) are answered by route
// stubs; everything else goes to the real server. All names, ids and links are placeholders.
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import type { Browser, BrowserContext, Locator, Page } from 'playwright-core'
import { LOCALES, translate, type Locale } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { ADMIN_PASSWORD, launch, startServer, USER_PASSWORD, type Server } from './harness'
import { shot } from './media'
import { register, type Account } from './photos_data'

const t = (locale: Locale, key: MessageKey, params?: Record<string, string | number>) => translate(locale, key, params)
const BROWSER_LANG: Record<Locale, string> = { en: 'en-US', 'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW' }
const SUB = '2026-12-22-1300-line-screens/media'
const FRIEND = 'https://line.me/R/ti/p/@cloudhome-demo'
const SEND = 'https://line.me/R/oaMessage/@cloudhome-demo/?K7M2QX4P'
const PAIR_SEND = 'https://line.me/R/oaMessage/@cloudhome-demo/?%2Fpair%20Q8W3ER5T'
const TG_LINK = 'https://t.me/cloudhome_demo_bot?start=K7M2QX4P'
const CHECKED = '2026-12-22T12:00:00Z'

interface Quota {
  state: 'known' | 'unavailable' | 'unlimited'
  limit: number | null
  used: number | null
  remaining: number | null
  warn_at: number | null
  reserve_at: number | null
  resets_at: string
  updated_at: string | null
}
const known = (used: number): Quota => ({ state: 'known', limit: 200, used, remaining: Math.max(0, 200 - used), warn_at: 150, reserve_at: 180, resets_at: '2027-01-01', updated_at: CHECKED })
const QUOTAS: Record<string, Quota> = {
  ok: known(40),
  low: known(165),
  reserve: known(185),
  out: known(200),
  unavailable: { state: 'unavailable', limit: null, used: null, remaining: null, warn_at: null, reserve_at: null, resets_at: '2027-01-01', updated_at: null },
  unlimited: { state: 'unlimited', limit: null, used: 1234, remaining: null, warn_at: null, reserve_at: null, resets_at: '2027-01-01', updated_at: CHECKED },
}

const adminItem = (n: number) => ({ id: `adm-${n}`, label: `Family admin ${n}`, masked_name: `F*** ${n}`, paired_at: '2026-12-01T10:00:00Z', unreachable: false })
const adminChat = (provider: 'line' | 'telegram', quota: Quota | null, admins = [adminItem(1)]) => ({
  provider,
  bot_username: provider === 'line' ? 'cloudhome-demo' : 'cloudhome_demo_bot',
  agent_name: provider === 'line' ? 'Cloud Home' : 'Cloud Home Bot',
  last_checked_at: CHECKED,
  members_connected: 2,
  members_total: 3,
  unreachable_members: [] as string[],
  quota,
  connected: true,
  state: 'ok',
  state_since: null,
  admins,
})
type AdminChatBody = ReturnType<typeof adminChat>

const meChat = (provider: 'line' | 'telegram', stage: string | null, state = 'ok') => ({
  provider,
  configured: true,
  linked: false,
  chat_name: null,
  linked_at: null,
  unreachable: false,
  bot_username: provider === 'line' ? 'cloudhome-demo' : 'cloudhome_demo_bot',
  agent_name: provider === 'line' ? 'Cloud Home' : 'Cloud Home Bot',
  state,
  stage,
})
const memberLink = (provider: 'line' | 'telegram') => ({
  provider,
  bot_username: provider === 'line' ? 'cloudhome-demo' : 'cloudhome_demo_bot',
  code: 'K7M2QX4P',
  link: provider === 'line' ? SEND : TG_LINK,
  friend_link: provider === 'line' ? FRIEND : null,
  expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
})

let server: Server
let browser: Browser
let me: Account
const contexts: BrowserContext[] = []

beforeAll(async () => {
  server = await startServer()
  me = await register(server.url, 'r068-owner', USER_PASSWORD)
  browser = await launch()
}, 120_000)
afterEach(async () => {
  for (const c of contexts.splice(0)) await c.close().catch(() => undefined)
})
afterAll(async () => {
  await browser?.close()
  server?.stop()
})

interface View {
  locale?: Locale
  scheme?: 'light' | 'dark'
  phone?: boolean
}

async function signedIn(v: View): Promise<Page> {
  const ctx = await browser.newContext({
    locale: BROWSER_LANG[v.locale ?? 'en'],
    colorScheme: v.scheme ?? 'light',
    viewport: v.phone ? { width: 390, height: 844 } : { width: 1280, height: 900 },
    hasTouch: v.phone ?? false,
  })
  ctx.setDefaultTimeout(15_000)
  contexts.push(ctx)
  const login = await ctx.request.post(`${server.url}/api/v1/auth/login`, { data: { identifier: me.email, password: USER_PASSWORD } })
  expect(login.status()).toBe(200)
  return ctx.newPage()
}

/** What the stubbed Administration endpoints do, and how often they were asked. */
interface AdminStub {
  chat: AdminChatBody
  checkReply: AdminChatBody
  gets: number
  checks: number
  pairings: number
}

async function admin(v: View, chat: AdminChatBody): Promise<{ page: Page; stub: AdminStub }> {
  const locale = v.locale ?? 'en'
  const stub: AdminStub = { chat, checkReply: chat, gets: 0, checks: 0, pairings: 0 }
  const page = await signedIn(v)
  await page.route('**/api/v1/admin/chat', (route) => {
    stub.gets++
    return route.fulfill({ json: { data: stub.chat } })
  })
  await page.route('**/api/v1/admin/chat/check', (route) => {
    stub.checks++
    stub.chat = stub.checkReply
    return route.fulfill({ json: { data: stub.checkReply } })
  })
  await page.route('**/api/v1/admin/chat/pairing', (route) => {
    stub.pairings++
    return route.fulfill({
      json: { data: { code: 'Q8W3ER5T', expires_at: new Date(Date.now() + 10 * 60_000).toISOString(), bot_username: 'cloudhome-demo', friend_link: FRIEND, link: PAIR_SEND } },
    })
  })
  await page.goto(`${server.url}/admin`)
  await page.getByRole('heading', { name: t(locale, 'pw.title') }).waitFor()
  await page.getByRole('textbox', { name: t(locale, 'pw.title') }).fill(ADMIN_PASSWORD)
  await page.getByRole('button', { name: t(locale, 'pw.go'), exact: true }).click()
  await page.locator('section[aria-labelledby="ad-chat"]').waitFor()
  return { page, stub }
}

const quotaCard = (page: Page) => page.locator('section.au-quota')

/** The pause threshold is drawn on the meter as .au-reserve: it must be painted, not a stale .tick hook. */
async function expectReserveMarkerVisible(card: Locator): Promise<void> {
  const marker = card.locator('.au-meter .au-reserve')
  expect(await marker.count()).toBe(1)
  expect(Number(await marker.evaluate((el) => getComputedStyle(el).opacity))).not.toBe(0)
  expect(await card.locator('.au-meter .tick').count()).toBe(0)
}

/** The number of text lines a (mono) element wraps to, from its height and line-height. */
const lineCount = (loc: Locator): Promise<number> =>
  loc.evaluate((el) => {
    const cs = getComputedStyle(el)
    const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2
    return Math.round(el.getBoundingClientRect().height / lh)
  })

async function connect(v: View, status: ReturnType<typeof meChat>, link = memberLink(status.provider as 'line' | 'telegram')): Promise<{ page: Page; stub: { status: ReturnType<typeof meChat>; gets: number } }> {
  const stub = { status, gets: 0 }
  const page = await signedIn(v)
  await page.route('**/api/v1/me/chat', (route) => {
    if (route.request().method() !== 'GET') return route.continue()
    stub.gets++
    return route.fulfill({ json: { data: stub.status } })
  })
  await page.route('**/api/v1/me/chat/link', (route) => route.fulfill({ json: { data: link } }))
  await page.goto(`${server.url}/settings/chat`)
  await page.getByRole('heading', { level: 1 }).waitFor()
  return { page, stub }
}

describe('R-068: Administration, monthly LINE messages', () => {
  const meter = (page: Page) => quotaCard(page).getByRole('meter')

  test.each(LOCALES)('known-ok 40 of 200: chip, figures, meter at 40, no notice (%s)', async (locale) => {
    const { page } = await admin({ locale }, adminChat('line', QUOTAS.ok))
    const card = quotaCard(page)
    await card.getByRole('heading', { name: t(locale, 'ad.q_title') }).waitFor()
    const text = await card.innerText()
    expect(text).toContain(t(locale, 'ad.q_chip_ok'))
    expect(text).toContain(t(locale, 'ad.q_used', { n: 40, m: 200 }))
    expect(text).toContain(t(locale, 'ad.q_left', { n: 160 }))
    expect(await meter(page).getAttribute('aria-valuenow')).toBe('40')
    expect(await meter(page).getAttribute('aria-valuemax')).toBe('200')
    expect(await card.getByRole('alert').count()).toBe(0)
    expect(await card.locator('.au-note').count()).toBe(0)
    expect(await card.locator('details').getAttribute('open')).toBeNull()
  })

  test.each(LOCALES)('running low 165 of 200: warning chip and note naming the pause threshold (%s)', async (locale) => {
    const { page } = await admin({ locale }, adminChat('line', QUOTAS.low))
    const card = quotaCard(page)
    await card.getByText(t(locale, 'ad.q_warn_t'), { exact: true }).waitFor()
    const text = await card.innerText()
    expect(text).toContain(t(locale, 'ad.q_chip_warn'))
    expect(text).toContain(t(locale, 'ad.q_warn_x', { n: 165, m: 200, r: 180 }))
    expect(await meter(page).getAttribute('aria-valuenow')).toBe('165')
    await expectReserveMarkerVisible(card)
    expect(await card.getByRole('alert').count()).toBe(0)
    expect(await card.locator('details').getAttribute('open')).not.toBeNull()
    if (locale === 'en') {
      await card.scrollIntoViewIfNeeded()
      await shot(page, 'admin-chat-quota-low-desktop-light-en', SUB)
    }
  })

  test('running low in the dark scheme', async () => {
    const { page } = await admin({ scheme: 'dark' }, adminChat('line', QUOTAS.low))
    await quotaCard(page).getByText(t('en', 'ad.q_warn_t'), { exact: true }).waitFor()
    await page.locator('section[aria-labelledby="ad-chat"]').scrollIntoViewIfNeeded()
    await shot(page, 'admin-chat-quota-low-desktop-dark-en', SUB)
  })

  test.each(LOCALES)('reserve reached 185 of 200: the paused-reminders wording, not the "at 180" wording (%s)', async (locale) => {
    const { page } = await admin({ locale, phone: true }, adminChat('line', QUOTAS.reserve))
    const card = quotaCard(page)
    await card.getByText(t(locale, 'ad.q_warn_t'), { exact: true }).waitFor()
    const text = await card.innerText()
    expect(text).toContain(t(locale, 'ad.q_reserve_x', { n: 185, m: 200 }))
    expect(text).not.toContain(t(locale, 'ad.q_warn_x', { n: 185, m: 200, r: 180 }))
    expect(await meter(page).getAttribute('aria-valuenow')).toBe('185')
    await expectReserveMarkerVisible(card)
    await card.scrollIntoViewIfNeeded()
    if (locale === 'zh-Hans') await shot(page, 'admin-chat-quota-reserve-phone-light-zh-Hans', SUB)
    if (locale === 'zh-Hant') await shot(page, 'admin-chat-quota-reserve-phone-light-zh-Hant', SUB)
  })

  test.each(LOCALES)('used up 200 of 200: an alert with the reset date, meter full (%s)', async (locale) => {
    const { page } = await admin({ locale }, adminChat('line', QUOTAS.out))
    const card = quotaCard(page)
    const alert = card.getByRole('alert')
    await alert.waitFor()
    expect(await alert.innerText()).toContain(t(locale, 'ad.q_out_t'))
    expect(await card.innerText()).toContain(t(locale, 'ad.q_chip_out'))
    expect(await meter(page).getAttribute('aria-valuenow')).toBe('200')
    expect(await card.locator('.au-meter .fill').evaluate((el) => (el as HTMLElement).style.width)).toBe('100%')
  })

  test('used up in the dark scheme keeps the chip and meter legible', async () => {
    const { page } = await admin({ scheme: 'dark' }, adminChat('line', QUOTAS.out))
    await quotaCard(page).getByRole('alert').waitFor()
    await quotaCard(page).scrollIntoViewIfNeeded()
    await shot(page, 'admin-chat-quota-out-desktop-dark-en', SUB)
  })

  test.each(LOCALES)('unavailable: Unknown chip, no figures, Check Now asks the box and shows the numbers (%s)', async (locale) => {
    const { page, stub } = await admin({ locale }, adminChat('line', QUOTAS.unavailable))
    stub.checkReply = adminChat('line', QUOTAS.ok)
    const card = quotaCard(page)
    await card.getByText(t(locale, 'ad.q_unk_t')).waitFor()
    expect(await card.innerText()).toContain(t(locale, 'ad.q_chip_unk'))
    expect(await card.getByRole('meter').count()).toBe(0)
    await card.getByRole('button', { name: t(locale, 'ad.chat_check') }).click()
    await card.getByRole('meter').waitFor()
    expect(stub.checks).toBe(1)
    expect(await card.innerText()).toContain(t(locale, 'ad.q_used', { n: 40, m: 200 }))
  })

  test('the Check Now button of the status row posts one check and takes the reply', async () => {
    const { page, stub } = await admin({}, adminChat('line', QUOTAS.ok))
    stub.checkReply = adminChat('line', QUOTAS.low)
    const group = page.locator('section[aria-labelledby="ad-chat"]')
    await group.locator('.cell-list').first().getByRole('button', { name: t('en', 'ad.chat_check') }).click()
    await quotaCard(page).getByText(t('en', 'ad.q_warn_t'), { exact: true }).waitFor()
    expect(stub.checks).toBe(1)
  })

  test.each(LOCALES)('unlimited: a "no monthly limit" chip and the sent count, no meter (%s)', async (locale) => {
    const { page } = await admin({ locale }, adminChat('line', QUOTAS.unlimited))
    const card = quotaCard(page)
    await card.getByText(t(locale, 'ad.q_unl_x', { n: 1234 })).waitFor()
    expect(await card.innerText()).toContain(t(locale, 'ad.q_unl_t'))
    expect(await card.getByRole('meter').count()).toBe(0)
  })

  test('the Chat group reads top to bottom: status, Administrators, then the Quota card', async () => {
    const { page } = await admin({}, adminChat('line', QUOTAS.ok))
    const group = page.locator('section[aria-labelledby="ad-chat"]')
    const y = async (loc: Locator) => (await loc.boundingBox())!.y
    const status = await y(group.locator('.cell-list').first())
    const admins = await y(group.getByRole('heading', { name: t('en', 'ad.chat_admins') }))
    const quota = await y(quotaCard(page))
    expect(status).toBeLessThan(admins)
    expect(admins).toBeLessThan(quota)
  })

  test('a Telegram box shows the status and administrators but no quota card', async () => {
    const { page } = await admin({}, adminChat('telegram', null))
    await page.getByText('Cloud Home Bot').waitFor()
    expect(await quotaCard(page).count()).toBe(0)
  })
})

describe('R-068: Pair an Administrator', () => {
  const open = async (page: Page, locale: Locale = 'en') => {
    await page.getByRole('button', { name: new RegExp(t(locale, 'ad.chat_pair')) }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByText('/pair Q8W3ER5T').waitFor()
    return dialog
  }

  test('desktop: the friend QR and the /pair message, no phone buttons', async () => {
    const { page, stub } = await admin({}, adminChat('line', QUOTAS.ok))
    const dialog = await open(page)
    expect(stub.pairings).toBe(1)
    expect(await dialog.getByRole('img', { name: t('en', 'chat.line_qr_alt') }).count()).toBe(1)
    expect(await dialog.getByRole('link').count()).toBe(0)
    expect(await dialog.innerText()).toContain(t('en', 'ad.pd_wait'))
    await shot(page, 'admin-pair-dialog-desktop-light-en', SUB)
  })

  test('phone: Add as Friend and Send Pairing Message carry the friend and the prefilled links', async () => {
    const { page } = await admin({ phone: true }, adminChat('line', QUOTAS.ok))
    const dialog = await open(page)
    expect(await dialog.getByRole('link', { name: t('en', 'chat.line_add') }).getAttribute('href')).toBe(FRIEND)
    expect(await dialog.getByRole('link', { name: t('en', 'ad.pd_send') }).getAttribute('href')).toBe(PAIR_SEND)
    expect(await dialog.getByRole('img').count()).toBe(0)
    const box = (await dialog.boundingBox())!
    const body = dialog.locator('.au-pair-body')
    expect(parseFloat(await body.evaluate((el) => getComputedStyle(el).paddingLeft))).toBeGreaterThanOrEqual(16)
    for (const h3 of await dialog.locator('.au-pair-step h3').all()) {
      expect((await h3.boundingBox())!.x - box.x).toBeGreaterThanOrEqual(16)
    }
    const code = dialog.locator('.au-pair-step .chat-kv .v.mono')
    expect(await code.innerText()).toBe('/pair Q8W3ER5T')
    expect(await lineCount(code)).toBe(1)
    expect(await lineCount(dialog.locator('.au-pair-step .chat-kv .k'))).toBe(1)
    await shot(page, 'admin-pair-dialog-phone-light-en', SUB)
  })

  test('closes itself with the "is paired" toast when the administrator list grows, and polling stops', async () => {
    const { page, stub } = await admin({}, adminChat('line', QUOTAS.ok))
    const dialog = await open(page)
    stub.chat = adminChat('line', QUOTAS.ok, [adminItem(1), adminItem(2)])
    await page.getByText(t('en', 'ad.chat_pair_toast', { name: 'Family admin 2' })).waitFor({ timeout: 8000 })
    expect(await dialog.count()).toBe(0)
    await page.getByText('Family admin 2').first().waitFor()
    const after = stub.gets
    await page.waitForTimeout(7000)
    expect(stub.gets).toBe(after)
  })

  test('Done closes the dialog and polling stops', async () => {
    const { page, stub } = await admin({}, adminChat('line', QUOTAS.ok))
    await open(page)
    await page.waitForTimeout(3500)
    const polling = stub.gets
    expect(polling).toBeGreaterThanOrEqual(2) // the page load and at least one poll
    await page.getByRole('button', { name: t('en', 'ad.pd_done') }).click()
    expect(await page.getByRole('dialog').count()).toBe(0)
    const after = stub.gets
    await page.waitForTimeout(7000)
    expect(stub.gets).toBe(after)
    expect(stub.pairings).toBe(1)
  })

  test('Telegram: the /pair message without a friend step or QR', async () => {
    const { page } = await admin({}, adminChat('telegram', null))
    const dialog = await open(page)
    expect(await dialog.getByRole('img').count()).toBe(0)
    expect(await dialog.getByText(t('en', 'ad.pd_s1')).count()).toBe(0)
  })
})

describe('R-068: Settings, Connect LINE', () => {
  test('desktop: the friend QR, the code as text, the Official Account row; no phone buttons', async () => {
    const { page } = await connect({}, meChat('line', 'awaiting_friend'))
    await page.getByRole('img', { name: t('en', 'chat.line_qr_alt') }).waitFor()
    expect(await page.getByRole('heading', { level: 1 }).innerText()).toBe(t('en', 'chat.title', { provider: 'LINE' }))
    expect(await page.getByText('K7M2 QX4P').count()).toBe(1)
    expect(await page.getByText('@cloudhome-demo').count()).toBe(1)
    expect(await page.getByRole('link', { name: t('en', 'chat.line_open_pc') }).getAttribute('href')).toBe(FRIEND)
    expect(await page.getByRole('link', { name: t('en', 'chat.line_send') }).count()).toBe(0)
    expect(await page.getByText(t('en', 'chat.line_added')).count()).toBe(0)
    await shot(page, 'settings-connect-line-desktop-light-en', SUB)
  })

  test('phone: Add as Friend and Send Code in LINE have the right hrefs; the QR is behind a button', async () => {
    const { page } = await connect({ phone: true }, meChat('line', 'awaiting_friend'))
    const add = page.getByRole('link', { name: t('en', 'chat.line_add') })
    await add.waitFor()
    expect(await add.getAttribute('href')).toBe(FRIEND)
    expect(await page.getByRole('link', { name: t('en', 'chat.line_send') }).getAttribute('href')).toBe(SEND)
    expect(await page.getByRole('img', { name: t('en', 'chat.line_qr_alt') }).count()).toBe(0)
    await page.getByRole('button', { name: t('en', 'chat.show_qr') }).click()
    await page.getByRole('img', { name: t('en', 'chat.line_qr_alt') }).waitFor()
  })

  test.each(LOCALES)('awaiting_code: the "Friend added" chip; both phone buttons stay enabled (%s)', async (locale) => {
    const { page } = await connect({ locale, phone: true }, meChat('line', 'awaiting_code'))
    await page.getByText(t(locale, 'chat.line_added')).waitFor()
    expect(await page.getByRole('link', { name: t(locale, 'chat.line_add') }).getAttribute('href')).toBe(FRIEND)
    expect(await page.getByRole('link', { name: t(locale, 'chat.line_send') }).getAttribute('href')).toBe(SEND)
    if (locale === 'zh-Hant') await shot(page, 'settings-connect-line-awaiting-code-phone-light-zh-Hant', SUB)
  })

  test('the stage follows the poll: friend added appears without a reload', async () => {
    const { page, stub } = await connect({}, meChat('line', 'awaiting_friend'))
    await page.getByRole('img', { name: t('en', 'chat.line_qr_alt') }).waitFor()
    expect(await page.getByText(t('en', 'chat.line_added')).count()).toBe(0)
    stub.status = meChat('line', 'awaiting_code')
    await page.getByText(t('en', 'chat.line_added')).waitFor({ timeout: 6000 })
  })

  test.each(LOCALES)('chat_in_use: a red alert, the code and QR stay usable (%s)', async (locale) => {
    const { page } = await connect({ locale }, meChat('line', 'chat_in_use'))
    const alert = page.getByRole('alert')
    await alert.waitFor()
    expect(await alert.innerText()).toContain(t(locale, 'chat.line_inuse_t'))
    expect(await alert.getAttribute('class')).toContain('err')
    expect(await page.getByRole('img', { name: t(locale, 'chat.line_qr_alt') }).count()).toBe(1)
    if (locale === 'en') await shot(page, 'settings-connect-line-chat-in-use-desktop-light-en', SUB)
  })

  test.each(LOCALES)('Chat is paused when the box cannot send; the connect steps stay (%s)', async (locale) => {
    const { page } = await connect({ locale }, meChat('line', 'awaiting_friend', 'credentials_rejected'))
    const note = page.getByRole('status').filter({ hasText: t(locale, 'chat.paused_t') })
    await note.waitFor()
    expect(await note.innerText()).toContain(t(locale, 'chat.paused_x', { provider: 'LINE' }))
    expect(await page.getByRole('img', { name: t(locale, 'chat.line_qr_alt') }).count()).toBe(1)
  })

  test('the dark scheme keeps the QR dark on white', async () => {
    const { page } = await connect({ scheme: 'dark' }, meChat('line', 'awaiting_friend'))
    const qr = page.getByRole('img', { name: t('en', 'chat.line_qr_alt') })
    await qr.waitFor()
    expect(await qr.evaluate((el) => getComputedStyle(el.parentElement!).backgroundColor)).toBe('rgb(255, 255, 255)')
    await shot(page, 'settings-connect-line-desktop-dark-en', SUB)
  })

  test('a Telegram box still shows the Telegram flow: Open Telegram, the t.me link, no LINE steps', async () => {
    const { page } = await connect({ phone: true }, meChat('telegram', 'awaiting_code'))
    const open = page.getByRole('link', { name: t('en', 'chat.open') })
    await open.waitFor()
    expect(await open.getAttribute('href')).toBe(TG_LINK)
    expect(await page.getByRole('heading', { level: 1 }).innerText()).toBe(t('en', 'chat.title', { provider: 'Telegram' }))
    expect(await page.getByText(t('en', 'chat.line_s1')).count()).toBe(0)
    expect(await page.getByRole('link', { name: t('en', 'chat.line_add') }).count()).toBe(0)
  })
})
