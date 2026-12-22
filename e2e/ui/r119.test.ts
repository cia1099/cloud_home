// R-119 in a real browser, per chat app (R-068 multi-app model): quiet, self-healing chat errors. The real server has no chat app on,
// so the chat endpoints are answered by the stubs of chat_stub.ts; the member list is the real /admin/users answer with the chat
// links patched in; everything else goes to the real server. All names are placeholders.
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import type { Browser, BrowserContext, Page } from 'playwright-core'
import { INTL_TAGS, LOCALES } from '../../ui/src/i18n/locale'
import { adminApp, adminChat, adminItem, adminOff, adminRejected, appBlock, chatGroup, linkedApp, openAdmin, signedIn, SINCE, stubMe, t, type AdminApp, type View } from './chat_stub'
import { ADMIN_PASSWORD, launch, startServer, USER_PASSWORD, type Server } from './harness'
import { shot } from './media'
import { register, type Account } from './photos_data'

const GUIDE = 'https://report.cia1099.cloudns.ch/setup/telegram/'
const LINE_GUIDE = 'https://report.cia1099.cloudns.ch/setup/line/'
const SUB = 'media'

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

/** The Administration page of a box with Telegram and LINE configured as given; `links` are the chat links the member list reports. */
async function admin(v: View, apps: AdminApp[], links: Record<string, { app: 'telegram' | 'line'; unreachable: boolean }[]> = {}): Promise<Page> {
  const page = await signedIn(browser, contexts, server.url, me.email, v)
  await openAdmin(page, server.url, v.locale ?? 'en', adminChat(...apps), links)
  await page.getByText('r119-guest').first().waitFor()
  return page
}

describe('R-119: Administration, one block per chat app', () => {
  test.each(LOCALES)('Telegram credentials_rejected: that block has the alert with the new-token steps and the Telegram guide, LINE keeps working (%s)', async (locale) => {
    const page = await admin({ locale }, [adminRejected('telegram', { admins: [adminItem(1)] }), adminApp('line')])
    const block = appBlock(page, 'telegram')
    const alert = block.getByRole('alert')
    await alert.waitFor()
    expect(await alert.innerText()).toContain(t(locale, 'ad.chat_rej_t'))
    expect(await alert.innerText()).toContain(t(locale, 'ad.chat_rej_x'))
    const link = alert.getByRole('link')
    expect(await link.getAttribute('href')).toBe(GUIDE)
    expect(await link.getAttribute('target')).toBe('_blank')
    expect(await link.getAttribute('rel')).toContain('noopener')
    expect(await block.innerText()).toContain(t(locale, 'ad.chat_paused'))
    // the other app is untouched
    const line = appBlock(page, 'line')
    expect(await line.getByRole('alert').count()).toBe(0)
    expect(await line.innerText()).toContain(t(locale, 'ad.chat_ok'))
    expect(await line.innerText()).not.toContain(t(locale, 'ad.chat_paused'))
    expect(await chatGroup(page).getByRole('alert').count()).toBe(1)
    await block.scrollIntoViewIfNeeded()
    if (locale === 'en') await shot(page, 'admin-credentials-rejected-desktop-light-en', SUB)
    if (locale === 'zh-Hans') await shot(page, 'admin-credentials-rejected-desktop-light-zh-Hans', SUB)
  })

  test.each(LOCALES)('LINE credentials_rejected: the LINE wording and guide, Telegram keeps working (%s)', async (locale) => {
    const page = await admin({ locale }, [adminApp('telegram'), adminRejected('line', { quota: null })])
    const alert = appBlock(page, 'line').getByRole('alert')
    await alert.waitFor()
    expect(await alert.innerText()).toContain(t(locale, 'ad.chat_rej_t_line'))
    expect(await alert.getByRole('link').getAttribute('href')).toBe(LINE_GUIDE)
    expect(await appBlock(page, 'telegram').getByRole('alert').count()).toBe(0)
    expect(await appBlock(page, 'telegram').innerText()).toContain(t(locale, 'ad.chat_ok'))
  })

  test('both apps rejected: two alerts, each with its own guide', async () => {
    const page = await admin({}, [adminRejected('telegram'), adminRejected('line', { quota: null })])
    await chatGroup(page).getByRole('alert').first().waitFor()
    expect(await chatGroup(page).getByRole('alert').count()).toBe(2)
    expect(await appBlock(page, 'telegram').getByRole('alert').getByRole('link').getAttribute('href')).toBe(GUIDE)
    expect(await appBlock(page, 'line').getByRole('alert').getByRole('link').getAttribute('href')).toBe(LINE_GUIDE)
  })

  test('credentials_rejected in the dark scheme', async () => {
    const page = await admin({ scheme: 'dark' }, [adminRejected('telegram'), adminApp('line')])
    await appBlock(page, 'telegram').getByRole('alert').waitFor()
    await chatGroup(page).scrollIntoViewIfNeeded()
    await shot(page, 'admin-credentials-rejected-desktop-dark-en', SUB)
  })

  test.each(LOCALES)('temporary_failure of LINE: a quiet status note with the time in the LINE block only, no alert, no guide link (%s)', async (locale) => {
    const page = await admin({ locale }, [adminApp('telegram'), adminApp('line', { state: 'temporary_failure', state_since: SINCE })])
    const note = appBlock(page, 'line').getByRole('status')
    await note.waitFor()
    const flat = (text: string) => text.replace(/\s+/g, ' ').trim() // English dates have a narrow no-break space before PM
    const since = await page.evaluate(([tag, iso]) => new Intl.DateTimeFormat(tag, { dateStyle: 'medium', timeStyle: 'short' }).format(Date.parse(iso!)), [INTL_TAGS[locale], SINCE]) // the browser's own ICU: Bun's prints "at" in English
    expect(flat(await note.innerText())).toBe(flat(t(locale, 'ad.chat_tmp', { since, app: 'LINE' })))
    expect(await chatGroup(page).getByRole('alert').count()).toBe(0)
    expect(await appBlock(page, 'telegram').getByRole('status').count()).toBe(0)
    expect(await page.locator(`a[href="${GUIDE}"], a[href="${LINE_GUIDE}"]`).count()).toBe(0)
  })

  test.each(LOCALES)('an unreachable administrator gets a chip and the explanation in that app only (%s)', async (locale) => {
    const page = await admin({ locale }, [adminApp('telegram', { admins: [adminItem(1, true), adminItem(2)] }), adminApp('line', { admins: [adminItem(3)] })])
    const rows = appBlock(page, 'telegram').locator('li.cell').filter({ hasText: 'Family admin' })
    await rows.first().waitFor()
    expect(await rows.count()).toBe(2)
    expect(await rows.nth(0).getByText(t(locale, 'ad.chat_unreach'), { exact: true }).count()).toBe(1)
    expect(await rows.nth(1).getByText(t(locale, 'ad.chat_unreach'), { exact: true }).count()).toBe(0)
    await appBlock(page, 'telegram').getByText(t(locale, 'ad.chat_unreach_x')).waitFor()
    expect(await appBlock(page, 'line').getByText(t(locale, 'ad.chat_unreach'), { exact: true }).count()).toBe(0)
    expect(await page.getByRole('alert').count()).toBe(0)
  })

  test('state ok with only reachable admins shows no notice and no explanation', async () => {
    const page = await admin({}, [adminApp('telegram'), adminApp('line')])
    await page.getByText('Family admin 1').first().waitFor()
    expect(await page.getByText(t('en', 'ad.chat_unreach_x')).count()).toBe(0)
    expect(await page.getByRole('alert').count()).toBe(0)
    expect(await chatGroup(page).getByRole('status').count()).toBe(0)
  })

  test.each(LOCALES)('members whose chat cannot be reached are named in that app block only (%s)', async (locale) => {
    const page = await admin({ locale }, [adminApp('telegram', { unreachable_members: ['r119-guest'] }), adminApp('line')])
    const block = appBlock(page, 'telegram')
    await block.getByText(t(locale, 'ad.chat_unra_t')).waitFor()
    expect(await block.innerText()).toContain(t(locale, 'ad.chat_unra_x_tg', { names: 'r119-guest' }))
    expect(await appBlock(page, 'line').getByText(t(locale, 'ad.chat_unra_t')).count()).toBe(0)
  })

  test.each(LOCALES)('no app on and nothing kept: the "no chat app is set up" state and no app block (%s)', async (locale) => {
    const page = await admin({ locale }, [adminOff('telegram', 0), adminOff('line', 0)])
    await chatGroup(page).getByRole('heading', { name: t(locale, 'ad.chat_none_t') }).waitFor()
    expect(await page.locator('section[aria-labelledby^="ad-chat-"]').count()).toBe(0)
  })

  test('the real server without any chat app reports both apps off and the page shows the "not set up" state', async () => {
    const res = await fetch(`${server.url}/api/v1/admin/chat`, { headers: { 'x-admin-password': ADMIN_PASSWORD } })
    const body = (await res.json()) as { data: { apps: { app: string; enabled: boolean; state: string; state_since: unknown; admins: unknown[]; members_connected: number }[] } }
    expect(body.data.apps.map((a) => [a.app, a.enabled, a.state, a.state_since, a.admins, a.members_connected])).toEqual([
      ['telegram', false, 'off', null, [], 0],
      ['line', false, 'off', null, [], 0],
    ])
    const page = await signedIn(browser, contexts, server.url, me.email, {})
    await page.goto(`${server.url}/admin`)
    await page.getByRole('textbox', { name: t('en', 'pw.title') }).fill(ADMIN_PASSWORD)
    await page.getByRole('button', { name: t('en', 'pw.go'), exact: true }).click()
    await chatGroup(page).getByRole('heading', { name: t('en', 'ad.chat_none_t') }).waitFor()
  })

  test.each(LOCALES)('a member with an unreachable Telegram link has the chip on that row only; the LINE row of the same person has none (%s)', async (locale) => {
    const page = await admin({ locale }, [adminApp('telegram'), adminApp('line')], {
      'r119-guest': [
        { app: 'telegram', unreachable: true },
        { app: 'line', unreachable: false },
      ],
      'r119-owner': [{ app: 'telegram', unreachable: false }],
    })
    const row = (who: string, app: string) => chatGroup(page).locator('li.cell').filter({ hasText: who }).filter({ hasText: app })
    await row('r119-guest', 'Telegram').getByText(t(locale, 'ad.chat_unreach'), { exact: true }).waitFor()
    expect(await row('r119-guest', 'LINE').getByText(t(locale, 'ad.chat_unreach'), { exact: true }).count()).toBe(0)
    expect(await row('r119-owner', 'Telegram').getByText(t(locale, 'ad.chat_unreach'), { exact: true }).count()).toBe(0)
    if (locale === 'en') await shot(page, 'admin-member-unreachable-desktop-light-en', SUB)
  })
})

describe('R-119: Settings, Chat Apps', () => {
  /** Chat Apps with Telegram and LINE linked; `telegram` and `line` say what the box reports for each. */
  async function settings(v: View, telegram: Partial<ReturnType<typeof linkedApp>>, line: Partial<ReturnType<typeof linkedApp>> = {}): Promise<Page> {
    const page = await signedIn(browser, contexts, server.url, me.email, v)
    await stubMe(page, [linkedApp('telegram', telegram), linkedApp('line', line)])
    await page.goto(`${server.url}/settings/chat`)
    await page.getByRole('heading', { name: t(v.locale ?? 'en', 'ap.title'), level: 1 }).waitFor()
    await page.getByRole('heading', { name: 'Telegram', level: 2 }).waitFor()
    return page
  }
  const card = (page: Page, app: 'Telegram' | 'LINE') => page.locator('section.chat-app').filter({ has: page.getByRole('heading', { name: app, level: 2 }) })

  test.each(LOCALES)('one unreachable chat: its card has the chip and the fix for that app; the other card and the page have no warning (%s)', async (locale) => {
    const page = await settings({ locale, phone: true }, { unreachable: true })
    expect(await card(page, 'Telegram').innerText()).toContain(t(locale, 'ap.chip_unr'))
    expect(await card(page, 'Telegram').innerText()).toContain(t(locale, 'ap.unr_x.tg'))
    expect(await card(page, 'LINE').innerText()).not.toContain(t(locale, 'ap.chip_unr'))
    expect(await card(page, 'LINE').innerText()).toContain(t(locale, 'chat.linked_t'))
    expect(await page.getByText(t(locale, 'ap.unr_t')).count()).toBe(0)
    if (locale === 'en') await shot(page, 'settings-chat-unreachable-phone-light-en', SUB)
    if (locale === 'zh-Hant') await shot(page, 'settings-chat-unreachable-phone-light-zh-Hant', SUB)
  })

  test.each(LOCALES)('no unreachable chat: no chip and no notice (%s)', async (locale) => {
    const page = await settings({ locale }, {})
    expect(await page.getByText(t(locale, 'ap.chip_unr')).count()).toBe(0)
    expect(await page.getByText(t(locale, 'ap.unr_t')).count()).toBe(0)
    expect(await page.getByRole('alert').count()).toBe(0)
  })

  test('LINE unreachable has the Official Account wording, not the bot wording', async () => {
    const page = await settings({}, {}, { unreachable: true })
    expect(await card(page, 'LINE').innerText()).toContain(t('en', 'ap.unr_x.line'))
    expect(await card(page, 'Telegram').innerText()).not.toContain(t('en', 'ap.unr_x.tg'))
  })
})
