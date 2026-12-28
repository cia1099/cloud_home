// Shared stand-ins for the chat endpoints (R-068 multi-app, R-091, R-119). The real binary only talks to api.telegram.org and
// api.line.me, which a test must not reach, so the box under test has no chat app on and the browser answers the chat endpoints
// (`/me/chat*`, `/admin/chat*`, the chat part of `/admin/users`) from these stubs; every other request goes to the real server.
// The shapes are the ones of spec/admin_chat.md section 20. All names, ids and links are placeholders.
import { expect } from 'bun:test'
import type { Browser, BrowserContext, Page } from 'playwright-core'
import { translate, type Locale } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { ADMIN_PASSWORD, USER_PASSWORD } from './harness'

export type App = 'telegram' | 'line'
export type AppState = 'off' | 'ok' | 'credentials_rejected' | 'temporary_failure'

export const t = (locale: Locale, key: MessageKey, params?: Record<string, string | number>) => translate(locale, key, params)
export const BROWSER_LANG: Record<Locale, string> = { en: 'en-US', 'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW' }
export const NAME: Record<App, string> = { telegram: 'Telegram', line: 'LINE' }
export const FRIEND = 'https://line.me/R/ti/p/@cloudhome-demo'
export const LINE_SEND = 'https://line.me/R/oaMessage/@cloudhome-demo/?K7M2QX4P'
export const PAIR_SEND = 'https://line.me/R/oaMessage/@cloudhome-demo/?%2Fpair%20Q8W3ER5T'
export const TG_LINK = 'https://t.me/cloudhome_demo_bot?start=K7M2QX4P'
export const CHECKED = '2026-12-22T12:00:00Z'
export const SINCE = '2026-12-20T08:30:00Z'
const BOT: Record<App, string> = { telegram: 'cloudhome_demo_bot', line: 'cloudhome-demo' }
const AGENT: Record<App, string> = { telegram: 'Cloud Home Bot', line: 'Cloud Home' }

export interface View {
  locale?: Locale
  scheme?: 'light' | 'dark'
  phone?: boolean
}

/** A page of a context that is signed in as `email` (the cookie stays in the context); the context is closed by the caller's `contexts`. */
export async function signedIn(browser: Browser, contexts: BrowserContext[], url: string, email: string, v: View): Promise<Page> {
  const ctx = await browser.newContext({
    locale: BROWSER_LANG[v.locale ?? 'en'],
    colorScheme: v.scheme ?? 'light',
    viewport: v.phone ? { width: 390, height: 844 } : { width: 1280, height: 900 },
    hasTouch: v.phone ?? false,
  })
  ctx.setDefaultTimeout(15_000)
  contexts.push(ctx)
  const login = await ctx.request.post(`${url}/api/v1/auth/login`, { data: { identifier: email, password: USER_PASSWORD } })
  expect(login.status()).toBe(200)
  return ctx.newPage()
}

// ---------------------------------------------------------------------------------------------------------------------
// Settings: GET /me/chat, POST /me/chat/link, DELETE /me/chat/{app}
// ---------------------------------------------------------------------------------------------------------------------

export interface MeApp {
  app: App
  enabled: boolean
  linked: boolean
  chat_name: string | null
  linked_at: string | null
  unreachable: boolean
  bot_username: string | null
  agent_name: string | null
  state: AppState
  stage: 'awaiting_friend' | 'awaiting_code' | 'chat_in_use' | null
}

/** One app as `GET /me/chat` lists it: on and not linked unless `over` says otherwise. */
export const meApp = (app: App, over: Partial<MeApp> = {}): MeApp => ({
  app,
  enabled: true,
  linked: false,
  chat_name: null,
  linked_at: null,
  unreachable: false,
  bot_username: BOT[app],
  agent_name: AGENT[app],
  state: 'ok',
  stage: null,
  ...over,
})
export const linkedApp = (app: App, over: Partial<MeApp> = {}): MeApp => meApp(app, { linked: true, chat_name: 'M***', linked_at: '2026-12-08T10:00:00Z', ...over })
/** Keys removed after the person linked: the link is kept, the box reports the app off and has no bot to name. */
export const offApp = (app: App, linked: boolean): MeApp => meApp(app, { enabled: false, state: 'off', bot_username: null, agent_name: null, ...(linked ? { linked: true, chat_name: 'M***', linked_at: '2026-12-08T10:00:00Z' } : {}) })

const memberLink = (app: App, code: string, ms: number) => ({
  app,
  bot_username: BOT[app],
  code,
  link: app === 'line' ? LINE_SEND : TG_LINK,
  friend_link: app === 'line' ? FRIEND : null,
  expires_at: new Date(Date.now() + ms).toISOString(),
})

/** What the stubbed `/me/chat*` endpoints hold and how they were used. Change `apps` between steps like the server's own state changes. */
export interface MeStub {
  apps: MeApp[]
  gets: number
  /** The app of every `POST /me/chat/link`, in order. */
  codes: App[]
  /** The app of every `DELETE /me/chat/{app}`, in order (the link is gone afterwards, as on the server). */
  unlinked: App[]
  /** How long the first code lives; later ones live ten minutes. */
  firstCodeMs: number
  requests: string[]
}

export async function stubMe(page: Page, apps: MeApp[], firstCodeMs = 600_000): Promise<MeStub> {
  const stub: MeStub = { apps, gets: 0, codes: [], unlinked: [], firstCodeMs, requests: [] }
  page.on('request', (r) => stub.requests.push(r.url()))
  await page.route('**/api/v1/me/chat/link', (route) => {
    const body = route.request().postDataJSON() as { app: App }
    stub.codes.push(body.app)
    return route.fulfill({ json: { data: memberLink(body.app, 'K7M2QX4P', stub.codes.length === 1 ? stub.firstCodeMs : 600_000) } })
  })
  await page.route(/\/api\/v1\/me\/chat\/(telegram|line)$/, (route) => {
    const app = new URL(route.request().url()).pathname.split('/').pop() as App
    stub.unlinked.push(app)
    stub.apps = stub.apps.map((a) => (a.app === app ? { ...a, linked: false, chat_name: null, linked_at: null, unreachable: false } : a))
    return route.fulfill({ json: { data: { ok: true } } })
  })
  await page.route('**/api/v1/me/chat', (route) => {
    stub.gets++
    const linkedOn = stub.apps.filter((a) => a.enabled && a.linked)
    return route.fulfill({ json: { data: { apps: stub.apps, all_unreachable: linkedOn.length > 0 && linkedOn.every((a) => a.unreachable) } } })
  })
  return stub
}

// ---------------------------------------------------------------------------------------------------------------------
// Administration: GET /admin/chat, POST /admin/chat/check, POST /admin/chat/pairing, chat links of GET /admin/users
// ---------------------------------------------------------------------------------------------------------------------

export interface AdminItem {
  id: string
  label: string
  masked_name: string
  paired_at: string
  unreachable: boolean
}
export const adminItem = (n: number, unreachable = false): AdminItem => ({ id: `adm-${n}`, label: `Family admin ${n}`, masked_name: `F*** ${n}`, paired_at: '2026-12-01T10:00:00Z', unreachable })

export interface Quota {
  state: 'known' | 'unavailable' | 'unlimited'
  limit: number | null
  used: number | null
  remaining: number | null
  warn_at: number | null
  reserve: number | null
  reserve_at: number | null
  resets_at: string
  updated_at: string | null
}
const known = (used: number): Quota => ({ state: 'known', limit: 200, used, remaining: Math.max(0, 200 - used), warn_at: 150, reserve: 20, reserve_at: 180, resets_at: '2027-01-01', updated_at: CHECKED })
export const QUOTAS: Record<string, Quota> = {
  ok: known(40),
  low: known(165),
  reserve: known(185),
  out: known(200),
  unavailable: { state: 'unavailable', limit: null, used: null, remaining: null, warn_at: null, reserve: null, reserve_at: null, resets_at: '2027-01-01', updated_at: null },
  unlimited: { state: 'unlimited', limit: null, used: 1234, remaining: null, warn_at: null, reserve: null, reserve_at: null, resets_at: '2027-01-01', updated_at: CHECKED },
}

export interface AdminApp {
  app: App
  enabled: boolean
  state: AppState
  state_since: string | null
  connected: boolean
  bot_username: string | null
  agent_name: string | null
  last_checked_at: string | null
  quota: Quota | null
  members_connected: number
  unreachable_members: string[]
  admins: AdminItem[]
}
/** An app that is on and healthy; LINE gets a quota unless `over` says otherwise. */
export const adminApp = (app: App, over: Partial<AdminApp> = {}): AdminApp => ({
  app,
  enabled: true,
  state: 'ok',
  state_since: null,
  connected: true,
  bot_username: BOT[app],
  agent_name: AGENT[app],
  last_checked_at: CHECKED,
  quota: app === 'line' ? QUOTAS.ok : null,
  members_connected: 2,
  unreachable_members: [],
  admins: [adminItem(1)],
  ...over,
})
export const adminOff = (app: App, kept: number): AdminApp =>
  adminApp(app, { enabled: false, state: 'off', connected: false, bot_username: null, agent_name: null, last_checked_at: null, quota: null, members_connected: kept, admins: [] })
export const adminRejected = (app: App, over: Partial<AdminApp> = {}): AdminApp =>
  adminApp(app, { state: 'credentials_rejected', state_since: SINCE, connected: false, members_connected: 0, ...over })

export interface AdminChatBody {
  members_total: number
  apps: AdminApp[]
}
export const adminChat = (...apps: AdminApp[]): AdminChatBody => ({ members_total: 3, apps })

/** What the stubbed Administration endpoints answer, and how often they were asked. */
export interface AdminStub {
  chat: AdminChatBody
  /** The body `POST /admin/chat/check` answers (and then keeps answering to `GET`). */
  checkReply: AdminChatBody
  gets: number
  /** The `app` query of every check (`null` for a check of every app). */
  checks: (string | null)[]
  /** The app of every pairing code asked for. */
  pairings: App[]
  /** `[username, app]` of every Remove Chat Link answered. */
  removed: [string, App][]
}

/**
 * The Administration page, unlocked. `links` gives the chat links the member list reports per username (`GET /admin/users` of the
 * real server, patched); a link removed through the page is answered and dropped from that list like the server would.
 */
export async function openAdmin(page: Page, serverUrl: string, locale: Locale, chat: AdminChatBody, links: Record<string, { app: App; unreachable: boolean }[]> = {}): Promise<AdminStub> {
  const stub: AdminStub = { chat, checkReply: chat, gets: 0, checks: [], pairings: [], removed: [] }
  await page.route('**/api/v1/admin/chat', (route) => {
    stub.gets++
    return route.fulfill({ json: { data: stub.chat } })
  })
  await page.route(/\/api\/v1\/admin\/chat\/check/, (route) => {
    stub.checks.push(new URL(route.request().url()).searchParams.get('app'))
    stub.chat = stub.checkReply
    return route.fulfill({ json: { data: stub.checkReply } })
  })
  await page.route('**/api/v1/admin/chat/pairing', (route) => {
    const body = route.request().postDataJSON() as { app: App }
    stub.pairings.push(body.app)
    return route.fulfill({
      json: { data: { app: body.app, code: 'Q8W3ER5T', expires_at: new Date(Date.now() + 10 * 60_000).toISOString(), bot_username: BOT[body.app], friend_link: body.app === 'line' ? FRIEND : null, link: body.app === 'line' ? PAIR_SEND : null } },
    })
  })
  const names = new Map<string, string>() // user id -> username, from the member list the page loaded
  await page.route(/\/api\/v1\/admin\/users\/[^/]+\/chat\/(telegram|line)$/, async (route) => {
    const [, , , , , id, , app] = new URL(route.request().url()).pathname.split('/')
    const username = names.get(id!)!
    stub.removed.push([username, app as App])
    links[username] = (links[username] ?? []).filter((l) => l.app !== app)
    return route.fulfill({ json: { data: { user_id: id, app, was_linked: true } } })
  })
  await page.route('**/api/v1/admin/users', async (route) => {
    const response = await route.fetch()
    const body = (await response.json()) as { data: { items: { id: string; username: string; chat_links: unknown[] }[] } }
    for (const item of body.data.items) {
      names.set(item.id, item.username)
      item.chat_links = links[item.username] ?? []
    }
    await route.fulfill({ response, json: body })
  })
  await page.goto(`${serverUrl}/admin`)
  await page.getByRole('heading', { name: t(locale, 'pw.title') }).waitFor()
  await page.getByRole('textbox', { name: t(locale, 'pw.title') }).fill(ADMIN_PASSWORD)
  await page.getByRole('button', { name: t(locale, 'pw.go'), exact: true }).click()
  await page.locator('section[aria-labelledby="ad-chat"]').waitFor()
  return stub
}

/** The Chat Apps group of Administration. */
export const chatGroup = (page: Page) => page.locator('section[aria-labelledby="ad-chat"]')
/** One app's block in that group. */
export const appBlock = (page: Page, app: App) => page.locator(`section[aria-labelledby="ad-chat-${app}"]`)
