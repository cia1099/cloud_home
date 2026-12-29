// R-068 in a real browser, the LINE parts of the multi-app model: the monthly message allowance in the LINE block of Administration,
// Pair an Administrator for each app, and the Connect pages of each app. The real server has no chat app on, so the chat endpoints
// are answered by the stubs of chat_stub.ts; everything else goes to the real server. All names, ids and links are placeholders.
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import type { Browser, BrowserContext, Locator, Page } from 'playwright-core'
import { LOCALES, type Locale } from '../../ui/src/i18n/locale'
import { adminApp, adminChat, adminItem, appBlock, FRIEND, LINE_SEND, linkedApp, meApp, openAdmin, PAIR_SEND, QUOTAS, signedIn, stubMe, t, TG_LINK, type AdminApp, type AdminStub, type MeApp, type MeStub, type Quota, type View } from './chat_stub'
import { launch, startServer, USER_PASSWORD, type Server } from './harness'
import { shot } from './media'
import { register, type Account } from './photos_data'

const SUB = '2026-12-22-1300-line-screens/media'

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

/** The Administration page of a box with Telegram and LINE on; `line` is what the LINE block reports. */
async function admin(v: View, line: AdminApp, telegram: AdminApp = adminApp('telegram')): Promise<{ page: Page; stub: AdminStub }> {
  const page = await signedIn(browser, contexts, server.url, me.email, v)
  const stub = await openAdmin(page, server.url, v.locale ?? 'en', adminChat(telegram, line))
  return { page, stub }
}

const lineWith = (quota: Quota | null, over: Partial<AdminApp> = {}) => adminApp('line', { quota, ...over })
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

/** `/settings/chat/<app>` with `apps` as the box reports them. */
async function connect(v: View, app: 'line' | 'telegram', apps: MeApp[], firstCodeMs?: number): Promise<{ page: Page; stub: MeStub }> {
  const page = await signedIn(browser, contexts, server.url, me.email, v)
  const stub = await stubMe(page, apps, firstCodeMs)
  await page.goto(`${server.url}/settings/chat/${app}`)
  await page.getByRole('heading', { level: 1 }).waitFor()
  return { page, stub }
}

describe('R-068: Administration, monthly LINE messages', () => {
  const meter = (page: Page) => quotaCard(page).getByRole('meter')

  test.each(LOCALES)('known-ok 40 of 200: chip, figures, meter at 40, no notice (%s)', async (locale) => {
    const { page } = await admin({ locale }, lineWith(QUOTAS.ok))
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
    const { page } = await admin({ locale }, lineWith(QUOTAS.low))
    const card = quotaCard(page)
    await card.getByText(t(locale, 'ad.q_warn_t'), { exact: true }).waitFor()
    const text = await card.innerText()
    expect(text).toContain(t(locale, 'ad.q_chip_warn'))
    expect(text).toContain(t(locale, 'ad.q_warn_x', { n: 165, m: 200, r: 180, k: 20 }))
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
    const { page } = await admin({ scheme: 'dark' }, lineWith(QUOTAS.low))
    await quotaCard(page).getByText(t('en', 'ad.q_warn_t'), { exact: true }).waitFor()
    await page.locator('section[aria-labelledby="ad-chat"]').scrollIntoViewIfNeeded()
    await shot(page, 'admin-chat-quota-low-desktop-dark-en', SUB)
  })

  test.each(LOCALES)('reserve reached 185 of 200: the paused-reminders wording, not the "at 180" wording (%s)', async (locale) => {
    const { page } = await admin({ locale, phone: true }, lineWith(QUOTAS.reserve))
    const card = quotaCard(page)
    await card.getByText(t(locale, 'ad.q_warn_t'), { exact: true }).waitFor()
    const text = await card.innerText()
    expect(text).toContain(t(locale, 'ad.q_reserve_x', { n: 185, m: 200, k: 20 }))
    expect(text).not.toContain(t(locale, 'ad.q_warn_x', { n: 185, m: 200, r: 180, k: 20 }))
    expect(await meter(page).getAttribute('aria-valuenow')).toBe('185')
    await expectReserveMarkerVisible(card)
    await card.scrollIntoViewIfNeeded()
    if (locale === 'zh-Hans') await shot(page, 'admin-chat-quota-reserve-phone-light-zh-Hans', SUB)
    if (locale === 'zh-Hant') await shot(page, 'admin-chat-quota-reserve-phone-light-zh-Hant', SUB)
  })

  test.each(LOCALES)('used up 200 of 200: an alert with the reset date, meter full (%s)', async (locale) => {
    const { page } = await admin({ locale }, lineWith(QUOTAS.out))
    const card = quotaCard(page)
    const alert = card.getByRole('alert')
    await alert.waitFor()
    expect(await alert.innerText()).toContain(t(locale, 'ad.q_out_t'))
    expect(await card.innerText()).toContain(t(locale, 'ad.q_chip_out'))
    expect(await meter(page).getAttribute('aria-valuenow')).toBe('200')
    expect(await card.locator('.au-meter .fill').evaluate((el) => (el as HTMLElement).style.width)).toBe('100%')
  })

  test('used up in the dark scheme keeps the chip and meter legible', async () => {
    const { page } = await admin({ scheme: 'dark' }, lineWith(QUOTAS.out))
    await quotaCard(page).getByRole('alert').waitFor()
    await quotaCard(page).scrollIntoViewIfNeeded()
    await shot(page, 'admin-chat-quota-out-desktop-dark-en', SUB)
  })

  test.each(LOCALES)('unavailable: Unknown chip, no figures, Check Now asks the box and shows the numbers (%s)', async (locale) => {
    const { page, stub } = await admin({ locale }, lineWith(QUOTAS.unavailable))
    stub.checkReply = adminChat(adminApp('telegram'), lineWith(QUOTAS.ok))
    const card = quotaCard(page)
    await card.getByText(t(locale, 'ad.q_unk_t')).waitFor()
    expect(await card.innerText()).toContain(t(locale, 'ad.q_chip_unk'))
    expect(await card.getByRole('meter').count()).toBe(0)
    await card.getByRole('button', { name: t(locale, 'ad.chat_check') }).click()
    await card.getByRole('meter').waitFor()
    expect(stub.checks).toEqual(['line']) // the quota card checks LINE only, not the whole box
    expect(await card.innerText()).toContain(t(locale, 'ad.q_used', { n: 40, m: 200 }))
  })

  test('the Check Now button of the status row posts one check and takes the reply', async () => {
    const { page, stub } = await admin({}, lineWith(QUOTAS.ok))
    stub.checkReply = adminChat(adminApp('telegram'), lineWith(QUOTAS.low))
    await appBlock(page, 'line').locator('.cell-list').first().getByRole('button', { name: t('en', 'ad.chat_check') }).click()
    await quotaCard(page).getByText(t('en', 'ad.q_warn_t'), { exact: true }).waitFor()
    expect(stub.checks).toEqual(['line'])
  })

  test.each(LOCALES)('unlimited: a "no monthly limit" chip and the sent count, no meter (%s)', async (locale) => {
    const { page } = await admin({ locale }, lineWith(QUOTAS.unlimited))
    const card = quotaCard(page)
    await card.getByText(t(locale, 'ad.q_unl_x', { n: 1234 })).waitFor()
    expect(await card.innerText()).toContain(t(locale, 'ad.q_unl_t'))
    expect(await card.getByRole('meter').count()).toBe(0)
  })

  test('the LINE block reads top to bottom: status, Quota card, then Administrators', async () => {
    const { page } = await admin({}, lineWith(QUOTAS.ok))
    const block = appBlock(page, 'line')
    const y = async (loc: Locator) => (await loc.boundingBox())!.y
    const status = await y(block.locator('.cell-list').first())
    const admins = await y(block.getByRole('heading', { name: t('en', 'ad.chat_admins', { app: 'LINE' }) }))
    const quota = await y(quotaCard(page))
    expect(status).toBeLessThan(quota)
    expect(quota).toBeLessThan(admins)
  })

  test('the quota card is in the LINE block only; the Telegram block has none', async () => {
    const { page } = await admin({}, lineWith(QUOTAS.ok))
    await quotaCard(page).waitFor()
    expect(await quotaCard(page).count()).toBe(1)
    expect(await appBlock(page, 'line').locator('section.au-quota').count()).toBe(1)
    expect(await appBlock(page, 'telegram').locator('section.au-quota').count()).toBe(0)
  })

  test('a LINE quota that is used up does not mark the Telegram block', async () => {
    const { page } = await admin({}, lineWith(QUOTAS.out))
    await quotaCard(page).getByRole('alert').waitFor()
    expect(await appBlock(page, 'telegram').getByRole('alert').count()).toBe(0)
    expect(await appBlock(page, 'telegram').innerText()).toContain(t('en', 'ad.chat_ok'))
  })
})

describe('R-068: Pair an Administrator', () => {
  const open = async (page: Page, app: 'line' | 'telegram' = 'line', locale: Locale = 'en') => {
    await page.getByRole('button', { name: `${t(locale, 'ad.chat_pair')} (${app === 'line' ? 'LINE' : 'Telegram'})` }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByText('/pair Q8W3ER5T').waitFor()
    return dialog
  }

  test('desktop: the friend QR and the /pair message, no phone buttons', async () => {
    const { page, stub } = await admin({}, lineWith(QUOTAS.ok))
    const dialog = await open(page)
    expect(stub.pairings).toEqual(['line'])
    expect(await dialog.getByRole('img', { name: t('en', 'chat.line_qr_alt') }).count()).toBe(1)
    expect(await dialog.getByRole('link').count()).toBe(0)
    expect(await dialog.innerText()).toContain(t('en', 'ad.pd_wait'))
    await shot(page, 'admin-pair-dialog-desktop-light-en', SUB)
  })

  test('phone: Add as Friend and Send Pairing Message carry the friend and the prefilled links', async () => {
    const { page } = await admin({ phone: true }, lineWith(QUOTAS.ok))
    const dialog = await open(page)
    expect(await dialog.getByRole('link', { name: t('en', 'chat.line_add') }).getAttribute('href')).toBe(FRIEND)
    expect(await dialog.getByRole('link', { name: t('en', 'ad.pd_send') }).getAttribute('href')).toBe(PAIR_SEND)
    expect(await dialog.getByRole('img').count()).toBe(0)
    const box = (await dialog.boundingBox())!
    // nothing inside touches the edge of the sheet
    const sheet = (await dialog.boundingBox())!
    expect((await dialog.locator('.au-pair-body').boundingBox())!.x - sheet.x).toBeGreaterThanOrEqual(16)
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
    const { page, stub } = await admin({}, lineWith(QUOTAS.ok))
    const dialog = await open(page)
    stub.chat = adminChat(adminApp('telegram'), lineWith(QUOTAS.ok, { admins: [adminItem(1), adminItem(2)] }))
    await page.getByText(t('en', 'ad.chat_pair_toast', { name: 'Family admin 2' })).waitFor({ timeout: 8000 })
    expect(await dialog.count()).toBe(0)
    await page.getByText('Family admin 2').first().waitFor()
    const after = stub.gets
    await page.waitForTimeout(7000)
    expect(stub.gets).toBe(after)
  })

  test('Done closes the dialog and polling stops', async () => {
    const { page, stub } = await admin({}, lineWith(QUOTAS.ok))
    await open(page)
    await page.waitForTimeout(3500)
    const polling = stub.gets
    expect(polling).toBeGreaterThanOrEqual(2) // the page load and at least one poll
    await page.getByRole('button', { name: t('en', 'ad.pd_done') }).click()
    expect(await page.getByRole('dialog').count()).toBe(0)
    const after = stub.gets
    await page.waitForTimeout(7000)
    expect(stub.gets).toBe(after)
    expect(stub.pairings).toEqual(['line'])
  })

  test('an administrator paired in Telegram does not close the LINE dialog', async () => {
    const { page, stub } = await admin({}, lineWith(QUOTAS.ok))
    const dialog = await open(page)
    stub.chat = adminChat(adminApp('telegram', { admins: [adminItem(1), adminItem(9)] }), lineWith(QUOTAS.ok))
    const polled = stub.gets
    await page.waitForTimeout(4000) // the dialog polls every three seconds
    expect(stub.gets).toBeGreaterThan(polled)
    expect(await dialog.count()).toBe(1)
    expect(await page.getByText(t('en', 'ad.chat_pair_toast', { name: 'Family admin 9' })).count()).toBe(0)
  })

  test('Telegram: the /pair message without a friend step or QR, for the Telegram app', async () => {
    const { page, stub } = await admin({}, lineWith(QUOTAS.ok))
    const dialog = await open(page, 'telegram')
    expect(stub.pairings).toEqual(['telegram'])
    expect(await dialog.getByRole('img').count()).toBe(0)
    expect(await dialog.getByText(t('en', 'ad.pd_s1')).count()).toBe(0)
  })
})

describe('R-068: Settings, Connect LINE', () => {
  /** Telegram on and unlinked next to LINE, which is in `line`. */
  const onLine = (line: Partial<MeApp>) => [meApp('telegram'), meApp('line', line)]

  test('desktop: the friend QR, the code as text, the Official Account row; no phone buttons', async () => {
    const { page } = await connect({}, 'line', onLine({ stage: 'awaiting_friend' }))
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
    const { page } = await connect({ phone: true }, 'line', onLine({ stage: 'awaiting_friend' }))
    const add = page.getByRole('link', { name: t('en', 'chat.line_add') })
    await add.waitFor()
    expect(await add.getAttribute('href')).toBe(FRIEND)
    expect(await page.getByRole('link', { name: t('en', 'chat.line_send') }).getAttribute('href')).toBe(LINE_SEND)
    expect(await page.getByRole('img', { name: t('en', 'chat.line_qr_alt') }).count()).toBe(0)
    await page.getByRole('button', { name: t('en', 'chat.show_qr') }).click()
    await page.getByRole('img', { name: t('en', 'chat.line_qr_alt') }).waitFor()
  })

  test.each(LOCALES)('awaiting_code: the "Friend added" chip; both phone buttons stay enabled (%s)', async (locale) => {
    const { page } = await connect({ locale, phone: true }, 'line', onLine({ stage: 'awaiting_code' }))
    await page.getByText(t(locale, 'chat.line_added')).waitFor()
    expect(await page.getByRole('link', { name: t(locale, 'chat.line_add') }).getAttribute('href')).toBe(FRIEND)
    expect(await page.getByRole('link', { name: t(locale, 'chat.line_send') }).getAttribute('href')).toBe(LINE_SEND)
    if (locale === 'zh-Hant') await shot(page, 'settings-connect-line-awaiting-code-phone-light-zh-Hant', SUB)
  })

  test('the stage follows the poll: friend added appears without a reload', async () => {
    const { page, stub } = await connect({}, 'line', onLine({ stage: 'awaiting_friend' }))
    await page.getByRole('img', { name: t('en', 'chat.line_qr_alt') }).waitFor()
    expect(await page.getByText(t('en', 'chat.line_added')).count()).toBe(0)
    stub.apps = onLine({ stage: 'awaiting_code' })
    await page.getByText(t('en', 'chat.line_added')).waitFor({ timeout: 6000 })
  })

  test.each(LOCALES)('chat_in_use: a red alert, the code and QR stay usable (%s)', async (locale) => {
    const { page } = await connect({ locale }, 'line', onLine({ stage: 'chat_in_use' }))
    const alert = page.getByRole('alert')
    await alert.waitFor()
    expect(await alert.innerText()).toContain(t(locale, 'chat.line_inuse_t'))
    expect(await alert.getAttribute('class')).toContain('err')
    expect(await page.getByRole('img', { name: t(locale, 'chat.line_qr_alt') }).count()).toBe(1)
    if (locale === 'en') await shot(page, 'settings-connect-line-chat-in-use-desktop-light-en', SUB)
  })

  test.each(LOCALES)('Chat is paused when the box cannot send; the connect steps stay (%s)', async (locale) => {
    const { page } = await connect({ locale }, 'line', onLine({ stage: 'awaiting_friend', state: 'credentials_rejected' }))
    const note = page.getByRole('status').filter({ hasText: t(locale, 'ap.paused_x', { app: 'LINE' }) })
    await note.waitFor()
    expect(await page.getByRole('img', { name: t(locale, 'chat.line_qr_alt') }).count()).toBe(1)
  })

  test('the dark scheme keeps the QR dark on white', async () => {
    const { page } = await connect({ scheme: 'dark' }, 'line', onLine({ stage: 'awaiting_friend' }))
    const qr = page.getByRole('img', { name: t('en', 'chat.line_qr_alt') })
    await qr.waitFor()
    expect(await qr.evaluate((el) => getComputedStyle(el.parentElement!).backgroundColor)).toBe('rgb(255, 255, 255)')
    await shot(page, 'settings-connect-line-desktop-dark-en', SUB)
  })

  test('the Telegram connect page shows the Telegram flow: Open Telegram, the t.me link, no LINE steps', async () => {
    const { page } = await connect({ phone: true }, 'telegram', [meApp('telegram', { stage: 'awaiting_code' }), meApp('line')])
    const open = page.getByRole('link', { name: t('en', 'chat.open') })
    await open.waitFor()
    expect(await open.getAttribute('href')).toBe(TG_LINK)
    expect(await page.getByRole('heading', { level: 1 }).innerText()).toBe(t('en', 'chat.title', { provider: 'Telegram' }))
    expect(await page.getByText(t('en', 'chat.line_s1')).count()).toBe(0)
    expect(await page.getByRole('link', { name: t('en', 'chat.line_add') }).count()).toBe(0)
  })

  test.each([
    ['LINE is already linked', [meApp('telegram'), linkedApp('line')]],
    ['the app is off on the box', [meApp('telegram'), meApp('line', { enabled: false, state: 'off' })]],
  ] as const)('%s: the connect page goes back to Chat Apps and asks for no code', async (_, apps) => {
    const { page, stub } = await connect({}, 'line', [...apps])
    await page.waitForURL('**/settings/chat')
    expect(stub.codes).toEqual([])
  })

  test('an unknown app name goes back to Chat Apps', async () => {
    const page = await signedIn(browser, contexts, server.url, me.email, {})
    await stubMe(page, [meApp('telegram'), meApp('line')])
    await page.goto(`${server.url}/settings/chat/whatsapp`)
    await page.waitForURL('**/settings/chat')
  })
})
