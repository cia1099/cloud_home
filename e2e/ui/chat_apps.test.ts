// R-068 multi-app model in a real browser: a box with Telegram and LINE configured at the same time. Settings -> Chat Apps (Connect per
// app, Unlink per app, an app turned off, a paused app, every link unreachable) and Administration -> Chat Apps (one block per app,
// one paused, the monthly LINE allowance only in the LINE block, Chat links with Remove Chat Link per app).
//
// The real binary only talks to api.telegram.org and api.line.me, which a test must not reach, so the chat endpoints are answered by
// the stubs of chat_stub.ts, except for "an app turned off": there the box has no keys (the state "keys removed after people linked")
// and the links are written into the real database, so the real endpoints and the real page answer. Names and ids are placeholders.
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import type { Browser, BrowserContext, Locator, Page } from 'playwright-core'
import { LOCALES, type Locale } from '../../ui/src/i18n/locale'
import { adminApp, adminChat, adminItem, adminOff, adminRejected, appBlock, chatGroup, linkedApp, meApp, NAME, offApp, openAdmin, signedIn, stubMe, t, type AdminStub, type App, type MeApp, type MeStub, type View } from './chat_stub'
import { ADMIN_PASSWORD, launch, startServer, USER_PASSWORD, type Server } from './harness'
import { shot, shotElement } from './media'
import { register, type Account } from './photos_data'

let server: Server
let browser: Browser
let me: Account
const contexts: BrowserContext[] = []

beforeAll(async () => {
  server = await startServer()
  me = await register(server.url, 'apps-owner', USER_PASSWORD)
  await register(server.url, 'apps-ming', USER_PASSWORD)
  await register(server.url, 'apps-ann', USER_PASSWORD)
  browser = await launch()
}, 120_000)
afterEach(async () => {
  for (const c of contexts.splice(0)) await c.close().catch(() => undefined)
})
afterAll(async () => {
  await browser?.close()
  server?.stop()
})

const card = (page: Page, app: App) => page.locator('section.chat-app').filter({ has: page.getByRole('heading', { name: NAME[app], level: 2 }) })
/** The state chips of an Administration app block (its first row). */
const chips = (block: Locator) => block.locator('.cell-list').first().locator('.chip')
const bothLinked = () => [linkedApp('telegram'), linkedApp('line')]

/** Settings -> Chat Apps with the apps as the box reports them. */
async function settings(v: View, apps: MeApp[]): Promise<{ page: Page; stub: MeStub }> {
  const page = await signedIn(browser, contexts, server.url, me.email, v)
  const stub = await stubMe(page, apps)
  await page.goto(`${server.url}/settings/chat`)
  await page.getByRole('heading', { name: t(v.locale ?? 'en', 'ap.title'), level: 1 }).waitFor()
  await page.getByRole('heading', { name: 'Telegram', level: 2 }).waitFor()
  return { page, stub }
}

describe('Settings, Chat Apps: two apps on one box', () => {
  test.each(LOCALES)('lists both apps in a fixed order; each unlinked app offers Connect, none offers Unlink (%s)', async (locale) => {
    const { page } = await settings({ locale }, [meApp('telegram'), meApp('line')])
    expect(await page.locator('section.chat-app h2').allInnerTexts()).toEqual(['Telegram', 'LINE'])
    for (const app of ['telegram', 'line'] as const) {
      expect(await card(page, app).getByRole('link', { name: `${t(locale, 'ap.connect')}: ${NAME[app]}` }).getAttribute('href')).toBe(`/settings/chat/${app}`)
      expect(await card(page, app).innerText()).toContain(t(locale, 'ap.not_linked'))
      expect(await card(page, app).getByRole('button').count()).toBe(0)
    }
    expect(await page.getByText(t(locale, 'ap.lead')).count()).toBe(1)
    expect(await page.getByText(t(locale, 'ap.appr_off')).count()).toBe(1) // nothing linked: the switch says why it is off
  })

  test.each([
    ['telegram', 'chat.open'],
    ['line', 'chat.line_add'],
  ] as const)('Connect on the %s card opens that app\'s own connect page and asks for a code of that app only', async (app, openKey) => {
    const { page, stub } = await settings({ phone: true }, [meApp('telegram'), meApp('line')])
    await card(page, app).getByRole('link', { name: `${t('en', 'ap.connect')}: ${NAME[app]}` }).click()
    await page.getByRole('link', { name: t('en', openKey) }).waitFor()
    expect(await page.getByRole('heading', { level: 1 }).innerText()).toBe(t('en', 'chat.title', { provider: NAME[app] }))
    expect(stub.codes).toEqual([app])
    expect(new URL(page.url()).pathname).toBe(`/settings/chat/${app}`)
    await page.getByRole('link', { name: t('en', 'ap.title') }).click() // the back link
    await page.getByRole('heading', { name: t('en', 'ap.title'), level: 1 }).waitFor()
  })

  test('when LINE gets linked the page returns to Chat Apps with a LINE toast, and the Telegram card is untouched', async () => {
    const { page, stub } = await settings({}, [linkedApp('telegram'), meApp('line')])
    await card(page, 'line').getByRole('link', { name: `${t('en', 'ap.connect')}: LINE` }).click()
    await page.getByRole('img', { name: t('en', 'chat.line_qr_alt') }).waitFor()
    stub.apps = bothLinked()
    await page.getByText(t('en', 'ap.toast_conn', { app: 'LINE' })).waitFor({ timeout: 8000 })
    await page.getByRole('heading', { name: t('en', 'ap.title'), level: 1 }).waitFor()
    await card(page, 'line').getByRole('button', { name: `${t('en', 'ap.unlink')}: LINE` }).waitFor()
    expect(await card(page, 'telegram').getByRole('button', { name: `${t('en', 'ap.unlink')}: Telegram` }).count()).toBe(1)
    expect(stub.codes).toEqual(['line'])
    expect(stub.unlinked).toEqual([])
  })

  test.each(LOCALES)('Unlink LINE with Telegram still linked: the alert names what stays, only LINE is unlinked (%s)', async (locale) => {
    const { page, stub } = await settings({ locale }, bothLinked())
    await card(page, 'line').getByRole('button', { name: `${t(locale, 'ap.unlink')}: LINE` }).click()
    const dialog = page.getByRole('alertdialog')
    const text = await dialog.innerText()
    expect(text).toContain(t(locale, 'ap.unl_t', { app: 'LINE' }))
    expect(text).toContain(t(locale, 'ap.unl_more', { app: 'LINE', others: 'Telegram' }))
    expect(text).toContain(t(locale, 'ap.unl_n.line'))
    expect(text).not.toContain(t(locale, 'ap.unl_last'))
    if (locale === 'en') await shot(page, 'settings-unlink-alert-one-of-two-desktop-light-en')
    await dialog.getByRole('button', { name: t(locale, 'ap.unlink'), exact: true }).click()
    await page.getByText(t(locale, 'ap.toast_unl', { app: 'LINE' })).waitFor()
    expect(stub.unlinked).toEqual(['line'])
    await card(page, 'line').getByRole('link', { name: `${t(locale, 'ap.connect')}: LINE` }).waitFor()
    expect(await card(page, 'telegram').getByRole('button', { name: `${t(locale, 'ap.unlink')}: Telegram` }).count()).toBe(1)
    expect(await card(page, 'telegram').innerText()).toContain(t(locale, 'chat.linked_t'))
  })

  test('Unlink Telegram names LINE as the one that stays and uses the Telegram note', async () => {
    const { page, stub } = await settings({}, bothLinked())
    await card(page, 'telegram').getByRole('button', { name: `${t('en', 'ap.unlink')}: Telegram` }).click()
    const text = await page.getByRole('alertdialog').innerText()
    expect(text).toContain(t('en', 'ap.unl_more', { app: 'Telegram', others: 'LINE' }))
    expect(text).toContain(t('en', 'ap.unl_n.tg'))
    await page.getByRole('alertdialog').getByRole('button', { name: t('en', 'files.cancel'), exact: true }).click()
    expect(stub.unlinked).toEqual([])
  })

  test.each(LOCALES)('Unlinking the last link says Approve New Devices turns off (%s)', async (locale) => {
    const { page, stub } = await settings({ locale, phone: true, scheme: 'dark' }, [linkedApp('telegram'), meApp('line')])
    await card(page, 'telegram').getByRole('button', { name: `${t(locale, 'ap.unlink')}: Telegram` }).click()
    const dialog = page.getByRole('alertdialog')
    expect(await dialog.innerText()).toContain(t(locale, 'ap.unl_last'))
    expect(await dialog.innerText()).not.toContain(t(locale, 'ap.unl_more', { app: 'Telegram', others: 'LINE' }))
    if (locale === 'zh-Hans') await shot(page, 'settings-unlink-alert-last-phone-dark-zh-Hans')
    await dialog.getByRole('button', { name: t(locale, 'ap.unlink'), exact: true }).click()
    await page.getByText(t(locale, 'ap.toast_unl', { app: 'Telegram' })).waitFor()
    expect(stub.unlinked).toEqual(['telegram'])
  })

  test('Cancel keeps the link', async () => {
    const { page, stub } = await settings({}, bothLinked())
    await card(page, 'line').getByRole('button', { name: `${t('en', 'ap.unlink')}: LINE` }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: t('en', 'files.cancel'), exact: true }).click()
    expect(await page.getByRole('alertdialog').count()).toBe(0)
    expect(stub.unlinked).toEqual([])
    expect(await card(page, 'line').getByRole('button', { name: `${t('en', 'ap.unlink')}: LINE` }).count()).toBe(1)
  })

  test.each(LOCALES)('one app off and its link kept: the card says off, Unlink stays, Connect is not offered, the other app is normal (%s)', async (locale) => {
    const { page } = await settings({ locale }, [linkedApp('telegram'), offApp('line', true)])
    const line = card(page, 'line')
    expect(await line.innerText()).toContain(t(locale, 'ap.chip_off'))
    expect(await line.innerText()).toContain(t(locale, 'ap.off_x', { app: 'LINE' }))
    expect(await line.getByRole('button', { name: `${t(locale, 'ap.unlink')}: LINE` }).count()).toBe(1)
    expect(await line.getByRole('link').count()).toBe(0)
    expect(await card(page, 'telegram').innerText()).toContain(t(locale, 'chat.linked_t'))
    expect(await card(page, 'telegram').innerText()).not.toContain(t(locale, 'ap.chip_off'))
  })

  test('one app paused: its card says paused and that the other app still gets every message; the other card is normal', async () => {
    const { page } = await settings({}, [linkedApp('telegram', { state: 'credentials_rejected' }), linkedApp('line')])
    expect(await card(page, 'telegram').innerText()).toContain(t('en', 'ad.chat_paused'))
    expect(await card(page, 'telegram').innerText()).toContain(t('en', 'ap.paused_x', { app: 'Telegram' }))
    expect(await card(page, 'line').innerText()).toContain(t('en', 'chat.linked_t'))
    expect(await card(page, 'line').innerText()).not.toContain(t('en', 'ad.chat_paused'))
    expect(await page.getByText(t('en', 'ap.unr_t')).count()).toBe(0)
  })

  test.each(LOCALES)('every link unreachable: the notice above the cards, a chip on each card, nothing unlinked (%s)', async (locale) => {
    const { page, stub } = await settings({ locale, phone: true }, [linkedApp('telegram', { unreachable: true }), linkedApp('line', { unreachable: true })])
    const notice = page.getByRole('status').filter({ hasText: t(locale, 'ap.unr_t') })
    await notice.waitFor()
    expect(await notice.innerText()).toContain(t(locale, 'ap.unr_x'))
    for (const app of ['telegram', 'line'] as const) {
      expect(await card(page, app).innerText()).toContain(t(locale, 'ap.chip_unr'))
      expect(await card(page, app).getByRole('button', { name: `${t(locale, 'ap.unlink')}: ${NAME[app]}` }).count()).toBe(1)
    }
    const above = (await notice.boundingBox())!.y < (await card(page, 'telegram').boundingBox())!.y
    expect(above).toBe(true)
    expect(stub.unlinked).toEqual([])
  })

  test('the notice disappears by itself when one chat becomes reachable again', async () => {
    const { page, stub } = await settings({}, [linkedApp('telegram', { unreachable: true }), linkedApp('line', { unreachable: true })])
    await page.getByText(t('en', 'ap.unr_t')).waitFor()
    stub.apps = [linkedApp('telegram'), linkedApp('line', { unreachable: true })]
    await page.reload()
    await page.getByRole('heading', { name: 'Telegram', level: 2 }).waitFor()
    expect(await page.getByText(t('en', 'ap.unr_t')).count()).toBe(0)
    expect(await card(page, 'line').innerText()).toContain(t('en', 'ap.chip_unr'))
  })

  test.each(LOCALES)('the Settings cell names what is connected (%s)', async (locale) => {
    const page = await signedIn(browser, contexts, server.url, me.email, { locale })
    await stubMe(page, bothLinked())
    await page.goto(`${server.url}/settings`)
    const apps = await page.evaluate((l) => new Intl.ListFormat(l, { type: 'conjunction' }).format(['Telegram', 'LINE']), locale)
    await page.getByText(t(locale, 'chat.cell_on', { apps })).waitFor()
  })

  test('the Chat Apps pictures: two apps desktop light, phone dark in Simplified Chinese, both linked, one paused', async () => {
    const desktop = await settings({}, [linkedApp('telegram'), meApp('line')])
    await shot(desktop.page, 'settings-chat-apps-two-desktop-light-en')
    const phone = await settings({ locale: 'zh-Hans', scheme: 'dark', phone: true }, [linkedApp('telegram'), meApp('line')])
    await shot(phone.page, 'settings-chat-apps-two-phone-dark-zh-Hans')
    const both = await settings({ phone: true }, bothLinked())
    await shot(both.page, 'settings-chat-apps-both-linked-phone-light-en')
    const paused = await settings({ scheme: 'dark' }, [linkedApp('telegram', { state: 'credentials_rejected' }), linkedApp('line')])
    await shot(paused.page, 'settings-chat-apps-one-paused-desktop-dark-en')
    const off = await settings({ locale: 'zh-Hant', phone: true }, [linkedApp('telegram'), offApp('line', true)])
    await shot(off.page, 'settings-chat-apps-line-off-phone-light-zh-Hant')
    const unr = await settings({ phone: true, scheme: 'dark' }, [linkedApp('telegram', { unreachable: true }), linkedApp('line', { unreachable: true })])
    await shot(unr.page, 'settings-chat-apps-all-unreachable-phone-dark-en')
  })
})

describe('Settings and Administration with the real server when an app is off (keys removed, links kept)', () => {
  const db = () => join(server.dir, 'drive', 'cloud_home_data', 'cloud_home.db')
  const sql = (statement: string) => {
    const run = spawnSync('sqlite3', [db(), statement])
    expect(run.status, run.stderr.toString()).toBe(0)
  }

  /** Writes a Telegram and a LINE link for the account, as if both apps had been on and their keys were removed since. */
  async function seed(name: string): Promise<{ page: Page; id: string }> {
    const who = await register(server.url, name, USER_PASSWORD)
    const page = await signedIn(browser, contexts, server.url, who.email, {})
    const id = ((await (await page.request.get(`${server.url}/api/v1/auth/me`)).json()) as { data: { id: string } }).data.id
    for (const app of ['telegram', 'line']) sql(`INSERT INTO member_app_links (user_id, app, sender_id, chat_id, label, linked_at) VALUES ('${id}', '${app}', 's-${name}-${app}', 'c-${name}-${app}', 'M***', '2026-12-08T10:00:00+00:00')`)
    return { page, id }
  }

  test('GET /me/chat reports both apps off with their links kept; Chat Apps shows both as off with Unlink and no Connect', async () => {
    const { page } = await seed('off-member')
    const body = (await (await page.request.get(`${server.url}/api/v1/me/chat`)).json()) as { data: { all_unreachable: boolean; apps: { app: string; enabled: boolean; linked: boolean; state: string }[] } }
    expect(body.data.apps.map((a) => [a.app, a.enabled, a.linked, a.state])).toEqual([
      ['telegram', false, true, 'off'],
      ['line', false, true, 'off'],
    ])
    expect(body.data.all_unreachable).toBe(false) // no link is on an app that is on
    await page.goto(`${server.url}/settings/chat`)
    await card(page, 'telegram').waitFor()
    for (const app of ['telegram', 'line'] as const) {
      expect(await card(page, app).innerText()).toContain(t('en', 'ap.chip_off'))
      expect(await card(page, app).getByRole('button', { name: `${t('en', 'ap.unlink')}: ${NAME[app]}` }).count()).toBe(1)
      expect(await card(page, app).getByRole('link').count()).toBe(0)
    }
  })

  test('unlinking the app that is off removes only that link in the real database', async () => {
    const { page } = await seed('off-unlink')
    await page.goto(`${server.url}/settings/chat`)
    await card(page, 'line').getByRole('button', { name: `${t('en', 'ap.unlink')}: LINE` }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: t('en', 'ap.unlink'), exact: true }).click()
    await page.getByText(t('en', 'ap.toast_unl', { app: 'LINE' })).waitFor()
    const body = (await (await page.request.get(`${server.url}/api/v1/me/chat`)).json()) as { data: { apps: { app: string; linked: boolean }[] } }
    expect(body.data.apps.map((a) => [a.app, a.linked])).toEqual([
      ['telegram', true],
      ['line', false],
    ])
  })

  test('Administration lists the kept links with the Off chip and Remove Chat Link per app; removing one keeps the other', async () => {
    const { id } = await seed('off-admin')
    const admin = await signedIn(browser, contexts, server.url, me.email, {})
    await admin.goto(`${server.url}/admin`)
    await admin.getByRole('textbox', { name: t('en', 'pw.title') }).fill(ADMIN_PASSWORD)
    await admin.getByRole('button', { name: t('en', 'pw.go'), exact: true }).click()
    const row = (app: App) => chatGroup(admin).locator('li.cell').filter({ hasText: 'off-admin' }).filter({ hasText: NAME[app] })
    await row('telegram').waitFor()
    expect(await row('telegram').getByText(t('en', 'ap.chip_off'), { exact: true }).count()).toBe(1)
    expect(await chips(appBlock(admin, 'line')).allInnerTexts()).toEqual([t('en', 'ap.chip_off')])
    await row('line').getByRole('button', { name: `${t('en', 'admin.acct.unlink')}: off-admin (LINE)` }).click()
    await admin.getByRole('alertdialog').getByRole('button', { name: t('en', 'admin.acct.unlink'), exact: true }).click()
    await admin.getByText(t('en', 'ad.chat_rm_toast', { app: 'LINE', name: 'off-admin' })).waitFor()
    await row('line').waitFor({ state: 'detached' })
    expect(await row('telegram').count()).toBe(1)
    const users = (await (await fetch(`${server.url}/api/v1/admin/users`, { headers: { 'x-admin-password': ADMIN_PASSWORD } })).json()) as { data: { items: { id: string; chat_links: { app: string }[] }[] } }
    expect(users.data.items.find((u) => u.id === id)!.chat_links.map((l) => l.app)).toEqual(['telegram'])
  })
})

describe('Administration, Chat Apps: one block per app', () => {
  async function admin(v: View, apps: ReturnType<typeof adminApp>[], links: Record<string, { app: App; unreachable: boolean }[]> = {}): Promise<{ page: Page; stub: AdminStub }> {
    const page = await signedIn(browser, contexts, server.url, me.email, v)
    const stub = await openAdmin(page, server.url, v.locale ?? 'en', adminChat(...apps), links)
    await page.getByText('apps-ming').first().waitFor()
    return { page, stub }
  }
  const people = { 'apps-ming': [{ app: 'telegram' as const, unreachable: true }, { app: 'line' as const, unreachable: false }], 'apps-ann': [{ app: 'line' as const, unreachable: false }] }

  test.each(LOCALES)('both apps get their own block in a fixed order, each with its own Check Now, members and administrators (%s)', async (locale) => {
    const { page, stub } = await admin({ locale }, [adminApp('telegram', { admins: [adminItem(1)] }), adminApp('line', { admins: [adminItem(2)] })])
    expect(await chatGroup(page).locator('section.au-chat-app h3.lbl').allInnerTexts()).toEqual(['Telegram', 'LINE'])
    expect(await appBlock(page, 'telegram').innerText()).toContain('Family admin 1')
    expect(await appBlock(page, 'telegram').innerText()).not.toContain('Family admin 2')
    expect(await appBlock(page, 'line').innerText()).toContain('Family admin 2')
    expect(await appBlock(page, 'telegram').innerText()).toContain(t(locale, 'ad.chat_agent_tg', { id: '@cloudhome_demo_bot' }))
    expect(await appBlock(page, 'line').innerText()).toContain(t(locale, 'ad.chat_agent_line', { id: '@cloudhome-demo' }))
    await Promise.all([page.waitForRequest((r) => r.url().includes('/admin/chat/check')), appBlock(page, 'telegram').locator('.cell-list').first().getByRole('button', { name: t(locale, 'ad.chat_check') }).click()])
    expect(stub.checks).toEqual(['telegram'])
    expect(await appBlock(page, 'telegram').getByRole('button', { name: new RegExp(t(locale, 'ad.chat_pair')) }).count()).toBe(1)
    expect(await appBlock(page, 'line').getByRole('button', { name: new RegExp(t(locale, 'ad.chat_pair')) }).count()).toBe(1)
  })

  test('Telegram paused, LINE works: the chip and the alert are in the Telegram block only', async () => {
    const { page } = await admin({}, [adminRejected('telegram'), adminApp('line')])
    const tg = appBlock(page, 'telegram')
    const line = appBlock(page, 'line')
    expect(await chips(tg).allInnerTexts()).toEqual([t('en', 'ad.chat_paused')])
    expect(await chips(line).allInnerTexts()).toEqual([t('en', 'ad.chat_ok')])
    expect(await tg.getByRole('alert').count()).toBe(1)
    expect(await line.getByRole('alert').count()).toBe(0)
    expect(await tg.getByRole('button', { name: `${t('en', 'ad.chat_check')}` }).count()).toBeGreaterThan(0) // Check Now is in the alert
    expect(await line.getByRole('button', { name: new RegExp(t('en', 'ad.chat_pair')) }).count()).toBe(1)
  })

  test('LINE off, Telegram works: the LINE block says the keys are not set and links are kept; no quota, no pairing; Telegram is normal', async () => {
    const { page } = await admin({}, [adminApp('telegram'), adminOff('line', 2)])
    const line = appBlock(page, 'line')
    expect(await chips(line).allInnerTexts()).toEqual([t('en', 'ap.chip_off')])
    expect(await line.innerText()).toContain(t('en', 'ad.chat_off_x.other', { app: 'LINE', n: 2 }))
    expect(await line.locator('section.au-quota').count()).toBe(0)
    expect(await line.getByRole('button').count()).toBe(0)
    expect(await chips(appBlock(page, 'telegram')).allInnerTexts()).toEqual([t('en', 'ad.chat_ok')])
  })

  test('a quota card exists once, in the LINE block, for a box with both apps', async () => {
    const { page } = await admin({}, [adminApp('telegram'), adminApp('line')])
    expect(await page.locator('section.au-quota').count()).toBe(1)
    expect(await appBlock(page, 'line').locator('section.au-quota').count()).toBe(1)
  })

  test.each(LOCALES)('Chat links: one row per person and app; Remove Chat Link per row removes that app only (%s)', async (locale) => {
    const { page, stub } = await admin({ locale }, [adminApp('telegram'), adminApp('line')], structuredClone(people))
    const rows = chatGroup(page).locator('li.cell').filter({ has: page.getByRole('button', { name: new RegExp(`^${t(locale, 'admin.acct.unlink')}: `) }) })
    await rows.first().waitFor()
    expect(await rows.count()).toBe(3)
    const row = (who: string, app: App) => rows.filter({ hasText: who }).filter({ hasText: NAME[app] })
    expect(await row('apps-ming', 'telegram').innerText()).toContain(t(locale, 'ad.chat_unreach'))
    expect(await row('apps-ming', 'line').innerText()).not.toContain(t(locale, 'ad.chat_unreach'))
    await row('apps-ming', 'line').getByRole('button').click()
    const dialog = page.getByRole('alertdialog')
    expect(await dialog.innerText()).toContain(t(locale, 'ad.chat_rm_t', { app: 'LINE', name: 'apps-ming' }))
    expect(await dialog.innerText()).toContain(t(locale, 'ad.chat_rm_x', { app: 'LINE', name: 'apps-ming' }))
    await dialog.getByRole('button', { name: t(locale, 'admin.acct.unlink'), exact: true }).click()
    await page.getByText(t(locale, 'ad.chat_rm_toast', { app: 'LINE', name: 'apps-ming' })).waitFor()
    expect(stub.removed).toEqual([['apps-ming', 'line']])
    await row('apps-ming', 'line').waitFor({ state: 'detached' })
    expect(await rows.count()).toBe(2)
    expect(await row('apps-ming', 'telegram').count()).toBe(1)
    expect(await row('apps-ann', 'line').count()).toBe(1)
  })

  test('Cancel on Remove Chat Link removes nothing', async () => {
    const { page, stub } = await admin({}, [adminApp('telegram'), adminApp('line')], structuredClone(people))
    await page.getByRole('button', { name: `${t('en', 'admin.acct.unlink')}: apps-ann (LINE)` }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: t('en', 'files.cancel'), exact: true }).click()
    expect(stub.removed).toEqual([])
    expect(await page.getByRole('button', { name: `${t('en', 'admin.acct.unlink')}: apps-ann (LINE)` }).count()).toBe(1)
  })

  test('nobody linked: no Chat links list', async () => {
    const { page } = await admin({}, [adminApp('telegram'), adminApp('line')])
    expect(await chatGroup(page).getByText(t('en', 'ad.chat_links'), { exact: true }).count()).toBe(0)
  })

  test('the Administration pictures: two blocks with one paused, the Chat links list, light desktop and dark phone', async () => {
    const desktop = await admin({}, [adminRejected('telegram', { members_connected: 0 }), adminApp('line', { quota: { ...adminApp('line').quota!, used: 165, remaining: 35 }, unreachable_members: ['apps-ming'], members_connected: 2 })], structuredClone(people))
    await shotElement(chatGroup(desktop.page), 'admin-chat-two-apps-one-paused-desktop-light-en')
    await shotElement(chatGroup(desktop.page).locator('ul.cell-list').last(), 'admin-chat-links-desktop-light-en')
    const phone = await admin({ locale: 'zh-Hans', scheme: 'dark', phone: true }, [adminRejected('telegram', { members_connected: 0 }), adminApp('line')], structuredClone(people))
    await shotElement(chatGroup(phone.page), 'admin-chat-two-apps-one-paused-phone-dark-zh-Hans')
    const off = await admin({ phone: true }, [adminApp('telegram'), adminOff('line', 2)], structuredClone(people))
    await shotElement(chatGroup(off.page), 'admin-chat-line-off-phone-light-en')
  })
})
