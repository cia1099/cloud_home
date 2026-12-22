// R-119 in a real browser: quiet, self-healing chat errors. The real server runs with CHAT_PROVIDER=none, so the three chat
// endpoints are answered by route stubs (GET /admin/chat, GET /me/chat) and the member list is the real /admin/users answer
// patched with `chat_unreachable`; everything else goes to the real server. All names are placeholders.
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import type { Browser, BrowserContext, Page } from 'playwright-core'
import { INTL_TAGS, LOCALES, translate, type Locale } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { ADMIN_PASSWORD, launch, startServer, USER_PASSWORD, type Server } from './harness'
import { shot } from './media'
import { register, type Account } from './photos_data'

const t = (locale: Locale, key: MessageKey, params?: Record<string, string | number>) => translate(locale, key, params)
const BROWSER_LANG: Record<Locale, string> = { en: 'en-US', 'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW' }
const GUIDE = 'https://report.cia1099.cloudns.ch/setup/telegram/'
const SINCE = '2026-12-20T08:30:00Z'
const SUB = 'media'

type State = 'off' | 'ok' | 'credentials_rejected' | 'temporary_failure'
interface Admin {
  id: string
  label: string
  masked_name: string
  paired_at: string
  unreachable: boolean
}
const group = (page: Page) => page.locator('section[aria-labelledby="ad-chat"]')
const admins = (...unreachable: boolean[]): Admin[] => unreachable.map((u, i) => ({ id: `adm-${i}`, label: `Family admin ${i + 1}`, masked_name: `F*** ${i + 1}`, paired_at: '2026-12-01T10:00:00Z', unreachable: u }))
const adminChat = (state: State, list: Admin[] = []) => ({
  provider: state === 'off' ? 'none' : 'telegram',
  bot_username: 'cloud_home_test_bot',
  agent_name: 'Cloud Home Bot',
  last_checked_at: SINCE,
  members_connected: 1,
  members_total: 2,
  unreachable_members: [],
  quota: null,
  connected: state === 'ok',
  state,
  state_since: state === 'credentials_rejected' || state === 'temporary_failure' ? SINCE : null,
  admins: list,
})

let server: Server
let browser: Browser
let me: Account
const contexts: BrowserContext[] = []

beforeAll(async () => {
  server = await startServer()
  me = await register(server.url, 'r119-owner', USER_PASSWORD)
  await register(server.url, 'r119-guest', USER_PASSWORD)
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

/** The Administration page, unlocked, with GET /admin/chat answered by `chat` (or by the real server when null) and the member named `unreachableMember` flagged. */
async function admin(v: View, chat: ReturnType<typeof adminChat> | null, unreachableMember?: string): Promise<Page> {
  const locale = v.locale ?? 'en'
  const page = await signedIn(v)
  if (chat) await page.route('**/api/v1/admin/chat', (route) => route.fulfill({ json: { data: chat } }))
  if (unreachableMember) {
    await page.route('**/api/v1/admin/users', async (route) => {
      const response = await route.fetch()
      const body = (await response.json()) as { data: { items: { username: string; chat_unreachable: boolean }[] } }
      for (const item of body.data.items) item.chat_unreachable = item.username === unreachableMember
      await route.fulfill({ response, json: body })
    })
  }
  await page.goto(`${server.url}/admin`)
  await page.getByRole('heading', { name: t(locale, 'pw.title') }).waitFor()
  const answered = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/admin/chat')
  await page.getByRole('textbox', { name: t(locale, 'pw.title') }).fill(ADMIN_PASSWORD)
  await page.getByRole('button', { name: t(locale, 'pw.go'), exact: true }).click()
  await answered
  await page.getByText('r119-guest').waitFor()
  return page
}

async function settingsChat(v: View, unreachable: boolean): Promise<Page> {
  const page = await signedIn(v)
  await page.route('**/api/v1/me/chat', (route) =>
    route.fulfill({ json: { data: { provider: 'telegram', state: 'ok', stage: null, bot_username: 'cloud_home_test_bot', agent_name: null, configured: true, linked: true, chat_name: 'F*** M***', linked_at: '2026-12-01T10:00:00Z', unreachable } } }),
  )
  await page.goto(`${server.url}/settings/chat`)
  await page.getByRole('heading', { name: t(v.locale ?? 'en', 'chat.title', { provider: 'Telegram' }) }).waitFor()
  await page.getByText('F*** M***').waitFor()
  return page
}

describe('R-119: Administration, Chat group', () => {
  test.each(LOCALES)('credentials_rejected: an alert with the new-token steps and a link to the Telegram guide (%s)', async (locale) => {
    const page = await admin({ locale }, adminChat('credentials_rejected', admins(false)))
    await page.getByRole('heading', { name: t(locale, 'ad.chat'), exact: true }).waitFor()
    const alert = page.getByRole('alert').filter({ hasText: t(locale, 'ad.chat_rej_t') })
    await alert.waitFor()
    expect(await alert.innerText()).toContain(t(locale, 'ad.chat_rej_x'))
    const link = alert.getByRole('link')
    expect(await link.getAttribute('href')).toBe(GUIDE)
    expect(await link.getAttribute('target')).toBe('_blank')
    expect(await link.getAttribute('rel')).toContain('noopener')
    expect(await link.innerText()).toContain(t(locale, 'ad.chat_help'))
    expect(await group(page).getByRole('status').count()).toBe(0)
    await group(page).scrollIntoViewIfNeeded()
    if (locale === 'en') await shot(page, 'admin-credentials-rejected-desktop-light-en', SUB)
    if (locale === 'zh-Hans') await shot(page, 'admin-credentials-rejected-desktop-light-zh-Hans', SUB)
  })

  test('credentials_rejected in the dark scheme', async () => {
    const page = await admin({ scheme: 'dark' }, adminChat('credentials_rejected', admins(false)))
    await page.getByRole('alert').filter({ hasText: t('en', 'ad.chat_rej_t') }).waitFor()
    await group(page).scrollIntoViewIfNeeded()
    await shot(page, 'admin-credentials-rejected-desktop-dark-en', SUB)
  })

  test.each(LOCALES)('temporary_failure: a quiet status note with the time, no alert, no guide link (%s)', async (locale) => {
    const page = await admin({ locale }, adminChat('temporary_failure'))
    const note = group(page).getByRole('status')
    await note.waitFor()
    const flat = (text: string) => text.replace(/\s+/g, ' ').trim() // English dates have a narrow no-break space before PM
    const since = await page.evaluate(([tag, iso]) => new Intl.DateTimeFormat(tag, { dateStyle: 'medium', timeStyle: 'short' }).format(Date.parse(iso!)), [INTL_TAGS[locale], SINCE]) // the browser's own ICU: Bun's prints "at" in English
    expect(flat(await note.innerText())).toBe(flat(t(locale, 'ad.chat_tmp', { since, provider: 'Telegram' })))
    expect(await group(page).getByRole('alert').count()).toBe(0)
    expect(await page.locator(`a[href="${GUIDE}"]`).count()).toBe(0)
  })

  test.each(LOCALES)('an unreachable admin gets a chip and the explanation; a reachable one does not (%s)', async (locale) => {
    const page = await admin({ locale }, adminChat('ok', admins(true, false)))
    const rows = group(page).locator('li.cell').filter({ hasText: 'Family admin' })
    await rows.first().waitFor()
    expect(await rows.count()).toBe(2)
    expect(await rows.nth(0).innerText()).toContain(t(locale, 'ad.chat_unreach'))
    expect(await rows.nth(1).innerText()).not.toContain(t(locale, 'ad.chat_unreach'))
    await group(page).getByText(t(locale, 'ad.chat_unreach_x')).waitFor()
    expect(await page.getByRole('alert').count()).toBe(0)
  })

  test('state ok with only reachable admins shows no notice and no explanation', async () => {
    const page = await admin({}, adminChat('ok', admins(false)))
    await page.getByText('Family admin 1').waitFor()
    expect(await page.getByText(t('en', 'ad.chat_unreach_x')).count()).toBe(0)
    expect(await page.getByRole('alert').count()).toBe(0)
    expect(await group(page).getByRole('status').count()).toBe(0)
  })

  test.each(LOCALES)('state off (stub) shows no Chat group (%s)', async (locale) => {
    const page = await admin({ locale }, adminChat('off'))
    expect(await group(page).count()).toBe(0)
    expect(await page.getByRole('heading', { name: t(locale, 'ad.chat'), exact: true }).count()).toBe(0)
  })

  test('the real server without a chat provider reports off and shows no Chat group', async () => {
    const page = await admin({}, null)
    const body = (await (await fetch(`${server.url}/api/v1/admin/chat`, { headers: { 'x-admin-password': ADMIN_PASSWORD } })).json()) as { data: { state: string; state_since: unknown; admins: unknown[] } }
    expect(body.data.state).toBe('off')
    expect(body.data.state_since).toBeNull()
    expect(body.data.admins).toEqual([])
    expect(await group(page).count()).toBe(0)
  })

  test.each(LOCALES)('a member with chat_unreachable has the chip and the hint on their own row only (%s)', async (locale) => {
    const page = await admin({ locale }, adminChat('off'), 'r119-guest')
    const guest = page.locator('li.au-row').filter({ hasText: 'r119-guest' })
    const owner = page.locator('li.au-row').filter({ hasText: 'r119-owner' })
    await guest.getByText(t(locale, 'ad.chat_unreach'), { exact: true }).waitFor()
    await guest.getByText(t(locale, 'ad.chat_unreach_x')).waitFor()
    expect(await owner.getByText(t(locale, 'ad.chat_unreach'), { exact: true }).count()).toBe(0)
    expect(await owner.getByText(t(locale, 'ad.chat_unreach_x')).count()).toBe(0)
    if (locale === 'en') await shot(page, 'admin-member-unreachable-desktop-light-en', SUB)
  })
})

describe('R-119: Settings, Connect Telegram', () => {
  test.each(LOCALES)('unreachable: true shows the alert with the fix (%s)', async (locale) => {
    const page = await settingsChat({ locale, phone: true }, true)
    const alert = page.getByRole('alert').filter({ hasText: t(locale, 'chat.unreachable') })
    await alert.waitFor()
    if (locale === 'en') await shot(page, 'settings-chat-unreachable-phone-light-en', SUB)
    if (locale === 'zh-Hant') await shot(page, 'settings-chat-unreachable-phone-light-zh-Hant', SUB)
  })

  test.each(LOCALES)('unreachable: false shows the linked chat and no alert (%s)', async (locale) => {
    const page = await settingsChat({ locale }, false)
    expect(await page.getByText(t(locale, 'chat.unreachable')).count()).toBe(0)
    expect(await page.getByRole('alert').count()).toBe(0)
  })
})
