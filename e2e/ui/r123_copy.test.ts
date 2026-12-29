// R-123: every copy button of the app, when the browser's clipboard is missing (a plain http host name: not a secure
// context, `navigator.clipboard` does not exist), refused (NotAllowedError) and allowed. What reached the clipboard is
// proved by pasting it, and the message must be on top, also above an open dialog or the photo viewer. The reset link's
// button on plain http is checked in r125_admin_signin.test.ts.
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from 'playwright-core'
import { adminApp, adminChat, FRIEND, linkedApp, meApp, PAIR_SEND, stubMe, t } from './chat_stub'
import { ADMIN_PASSWORD, startServer, USER_PASSWORD, type Server } from './harness'
import { shot } from './media'
import { api, baseJpegs, register, upload, withExifGps, type Account } from './photos_data'

const SUB = 'r125'

let server: Server
/** A box whose Administration is off: the page that shows the home address. */
let closed: Server
let plain: Browser
let me: Account
const contexts: BrowserContext[] = []

const box = (url: string) => url.replace('127.0.0.1', 'box.test')

beforeAll(async () => {
  server = await startServer()
  closed = await startServer({ ADMIN_PASSWORD: '' })
  plain = await chromium.launch({ headless: true, args: ['--host-resolver-rules=MAP box.test 127.0.0.1'] })
  me = await register(server.url, 'copy-owner', USER_PASSWORD)
  await register(closed.url, 'copy-owner', USER_PASSWORD)
  const [jpeg] = await baseJpegs(plain)
  await upload(server.url, me, 'trip.jpg', withExifGps(jpeg, '2026:05:02 10:00:00', 25.033, 121.5654), 'image/jpeg')
  await upload(server.url, me, 'packing.txt', Buffer.from('two tents'), 'text/plain')
}, 120_000)
afterEach(async () => {
  for (const c of contexts.splice(0)) await c.close().catch(() => undefined)
})
afterAll(async () => {
  await plain?.close()
  server?.stop()
  closed?.stop()
})

/** Signs in through the form, so that the cookie belongs to the host name the page is on. */
async function open(base: string, options: { phone?: boolean; init?: () => void; permissions?: string[] } = {}): Promise<Page> {
  const context = await plain.newContext({
    locale: 'en-US',
    viewport: options.phone ? { width: 390, height: 844 } : { width: 1280, height: 860 },
    hasTouch: options.phone ?? false,
    permissions: options.permissions,
  })
  context.setDefaultTimeout(12_000)
  contexts.push(context)
  if (options.init) await context.addInitScript(options.init)
  const page = await context.newPage()
  await page.goto(`${base}/signin`)
  await page.locator('#identifier').fill(me.email)
  await page.locator('input[type=password]').fill(USER_PASSWORD)
  await page.locator('input[type=password]').press('Enter')
  await page.waitForURL('**/files**')
  return page
}

/** A field of its own inside whatever is on top, so that the paste lands. */
async function scratch(page: Page): Promise<Locator> {
  await page.evaluate(() => {
    const host = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.querySelector('[aria-modal="true"]') ?? document.body
    const field = document.createElement('textarea')
    field.id = 'scratch'
    host.append(field)
    field.focus()
  })
  return page.locator('#scratch')
}

/** Puts something else on the clipboard first: what is pasted afterwards can only come from the button. */
async function spoil(page: Page) {
  const field = await scratch(page)
  await field.fill('nothing was copied')
  await field.selectText()
  await page.keyboard.press('ControlOrMeta+c')
  await field.evaluate((el) => el.remove())
}

async function pasted(page: Page): Promise<string> {
  const field = await scratch(page)
  await page.keyboard.press('ControlOrMeta+v')
  const value = await field.inputValue()
  await field.evaluate((el) => el.remove())
  return value
}

/** The message is what a person sees at its place: nothing, no dialog and no backdrop, lies over it. */
async function onTop(page: Page, text: string) {
  const toast = page.locator('.toast').filter({ hasText: text })
  await toast.waitFor()
  await page.waitForTimeout(250) // its entrance
  const hit = await toast.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    return { covered: !el.contains(top), inside: r.x >= 0 && r.y >= 0 && r.right <= innerWidth && r.bottom <= innerHeight }
  })
  expect(hit).toEqual({ covered: false, inside: true })
}

/** Press a copy button: the message is on top and the text is on the clipboard. */
async function copies(page: Page, button: Locator, expected: string | RegExp, message = t('en', 'chat.copied')): Promise<string> {
  await spoil(page)
  await button.click()
  await onTop(page, message)
  const got = await pasted(page)
  if (typeof expected === 'string') expect(got).toBe(expected)
  else expect(got).toMatch(expected)
  await page.locator('.toast').waitFor({ state: 'detached' }) // the next button must show its own message
  return got
}

async function shareDialog(page: Page, base: string): Promise<{ dialog: Locator; link: string }> {
  await page.goto(`${base}/files`)
  if (page.viewportSize()!.width < 700) await page.getByRole('button', { name: t('en', 'files.select_item', { name: 'packing.txt' }) }).click()
  await page.getByRole('button', { name: t('en', 'files.actions', { name: 'packing.txt' }) }).click()
  await page.getByRole('menuitem', { name: t('en', 'share.action') }).click()
  const dialog = page.getByRole('dialog', { name: t('en', 'share.dialog.title', { name: 'packing.txt' }) })
  const create = dialog.getByRole('button', { name: t('en', 'share.create_link'), exact: true })
  const field = dialog.getByRole('textbox')
  await create.or(field).first().waitFor()
  if (await create.isVisible()) await create.click()
  return { dialog, link: await field.inputValue() }
}

test('the plain http host name is not a secure context and has no Clipboard API', async () => {
  const page = await open(box(server.url))
  expect(await page.evaluate(() => [isSecureContext, typeof navigator.clipboard])).toEqual([false, 'undefined'])
  expect(await (await open(server.url)).evaluate(() => isSecureContext)).toBe(true)
})

describe('plain http: every copy button puts its text on the clipboard', () => {
  test.each([false, true])('share dialog, then Shared by You (phone %p)', async (phone) => {
    const url = box(server.url)
    const page = await open(url, { phone })
    const { dialog, link } = await shareDialog(page, url)
    expect(link).toStartWith(`${url}/s/`)
    await spoil(page)
    await dialog.getByRole('button', { name: t('en', 'share.copy_link') }).click()
    await onTop(page, t('en', 'share.link_copied'))
    await shot(page, `copy-in-dialog-plain-http-${phone ? 'phone' : 'desktop'}`, SUB)
    expect(await pasted(page)).toBe(link)
    await page.goto(`${url}/shared`)
    const again = page.getByRole('button', { name: `${t('en', 'share.copy_link')}: packing.txt` }).first()
    await copies(page, again, /\/s\/[\w-]+$/, t('en', 'share.link_copied'))
  })

  test('Pair an Administrator', async () => {
    const url = box(server.url)
    const page = await open(url)
    // chat_stub's openAdmin asks the server from Node, which does not know box.test: the two chat endpoints are enough here
    await page.route('**/api/v1/admin/chat', (route) => route.fulfill({ json: { data: adminChat(adminApp('telegram'), adminApp('line')) } }))
    await page.route('**/api/v1/admin/chat/pairing', (route) =>
      route.fulfill({ json: { data: { app: 'line', code: 'Q8W3ER5T', expires_at: new Date(Date.now() + 600_000).toISOString(), bot_username: 'cloudhome-demo', friend_link: FRIEND, link: PAIR_SEND } } }),
    )
    await page.goto(`${url}/admin`)
    await page.locator('.au-state input').fill(ADMIN_PASSWORD)
    await page.locator('.au-state input').press('Enter')
    await page.getByRole('button', { name: `${t('en', 'ad.chat_pair')} (LINE)` }).click()
    const dialog = page.getByRole('dialog')
    await copies(page, dialog.getByRole('button', { name: t('en', 'chat.copy', { what: t('en', 'ad.pd_message') }) }), '/pair Q8W3ER5T')
  })

  test('Administration that is off: the line for .env and both home addresses', async () => {
    const url = box(closed.url)
    const page = await open(url)
    await page.goto(`${url}/admin`)
    await copies(page, page.locator('.au-code').getByRole('button', { name: t('en', 'ad.copy') }), 'ADMIN_PASSWORD=', t('en', 'ad.copied'))
    const lines = page.locator('.au-addr')
    await lines.first().waitFor()
    for (let i = 0; i < (await lines.count()); i++) {
      const shown = (await lines.nth(i).locator('code').innerText()).replace(/\s/g, '')
      expect(shown).toStartWith('http://')
      await copies(page, lines.nth(i).getByRole('button', { name: t('en', 'ad.copy') }), shown, t('en', 'ad.copied'))
    }
  })

  test('Telegram connect: bot, code and message', async () => {
    const url = box(server.url)
    const page = await open(url)
    await stubMe(page, [meApp('telegram'), meApp('line')])
    await page.goto(`${url}/settings/chat/telegram`)
    const button = (what: 'chat.bot' | 'chat.code' | 'chat.msg') => page.getByRole('button', { name: t('en', 'chat.copy', { what: t('en', what) }) })
    await copies(page, button('chat.bot'), /cloudhome_demo_bot/)
    await copies(page, button('chat.code'), 'K7M2QX4P')
    await copies(page, button('chat.msg'), /K7M2QX4P/)
  })

  test('LINE connect: code and account', async () => {
    const url = box(server.url)
    const page = await open(url)
    await stubMe(page, [linkedApp('telegram'), meApp('line')])
    await page.goto(`${url}/settings/chat/line`)
    const button = (what: 'chat.code' | 'chat.line_account') => page.getByRole('button', { name: t('en', 'chat.copy', { what: t('en', what) }) })
    await copies(page, button('chat.code'), 'K7M2QX4P')
    await copies(page, button('chat.line_account'), /cloudhome-demo/)
  })

  test('the note inside a chat app\'s browser, on a reset link', async () => {
    const url = box(server.url)
    const headers = { 'x-admin-password': ADMIN_PASSWORD }
    const users = await (await api(server.url, '/admin/users', { headers })).json() as { data: { items: { id: string; username: string }[] } }
    const id = users.data.items.find((u) => u.username === 'copy-owner')!.id
    const made = await api(server.url, `/admin/users/${id}/reset-link`, { method: 'POST', headers })
    expect(made.status).toBeLessThan(300)
    const { data } = await made.json() as { data: Record<string, string> }
    const path = new URL(data.url ?? data.link, url).pathname
    const page = await open(url, { init: () => Object.assign(window, { TelegramWebviewProxy: {} }) })
    await page.goto(`${url}${path}`)
    await spoil(page)
    await page.locator('.inapp-note').getByRole('button', { name: t('en', 'reset.inapp_copy') }).click()
    await onTop(page, t('en', 'reset.inapp_copied'))
    expect(await pasted(page)).toBe(`${url}${path}`)
  })

  test('the place name in the photo viewer', async () => {
    const url = box(server.url)
    const page = await open(url)
    await page.goto(`${url}/photos`)
    await page.locator('.ph[role="option"]').first().dblclick()
    const viewer = page.locator('.lightbox')
    await viewer.waitFor()
    await page.keyboard.press('i')
    const name = (await viewer.locator('.mp-nmb').innerText()).split('\n').map((s) => s.trim()).filter(Boolean)
    await copies(page, viewer.getByRole('button', { name: t('en', 'lb.copy_place') }), name.join(', '), t('en', 'lb.place_copied'))
  })
})

/** The browser has the API and refuses it, as Chromium does without the permission or the gesture. */
const refuse = () => {
  navigator.clipboard.writeText = () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError'))
}
/** …and the old copy command does not work either. */
const refuseBoth = () => {
  navigator.clipboard.writeText = () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError'))
  document.execCommand = () => false
}

describe('the clipboard is refused (NotAllowedError)', () => {
  test('the copy command does it: the message says copied and the link is on the clipboard', async () => {
    const page = await open(server.url, { init: refuse })
    const { dialog, link } = await shareDialog(page, server.url)
    await spoil(page)
    await dialog.getByRole('button', { name: t('en', 'share.copy_link') }).click()
    await onTop(page, t('en', 'share.link_copied'))
    expect(await pasted(page)).toBe(link)
  })

  test.each([false, true])('nothing can copy: the link is left selected with how to copy it (phone %p)', async (phone) => {
    const page = await open(server.url, { phone, init: refuseBoth })
    const { dialog, link } = await shareDialog(page, server.url)
    await spoil(page)
    await dialog.getByRole('button', { name: t('en', 'share.copy_link') }).click()
    const how = dialog.getByRole('status').filter({ hasText: phone ? t('en', 'copy.touch') : t('en', 'copy.cmd') })
    await how.waitFor()
    expect(await page.locator('.toast').count()).toBe(0)
    const selected = await dialog.getByRole('textbox').evaluate((el: HTMLInputElement) => [document.activeElement === el, el.value.slice(el.selectionStart!, el.selectionEnd!)])
    expect(selected).toEqual([true, link])
    await shot(page, `copy-denied-${phone ? 'phone' : 'desktop'}`, SUB)
    // the person presses the keys: it is copied, and the message now says so
    await page.keyboard.press('ControlOrMeta+c')
    await onTop(page, t('en', 'share.link_copied'))
    await how.waitFor({ state: 'detached' })
    expect(await pasted(page)).toBe(link)
  })

  test('a button with no field opens one with the text selected', async () => {
    const page = await open(server.url, { init: refuseBoth })
    await shareDialog(page, server.url)
    await page.goto(`${server.url}/shared`)
    await spoil(page)
    await page.getByRole('button', { name: `${t('en', 'share.copy_link')}: packing.txt` }).first().click()
    const field = page.getByRole('dialog').getByRole('textbox', { name: t('en', 'copy.field') })
    await field.waitFor()
    const [value, selected] = await field.evaluate((el: HTMLInputElement) => [el.value, el.value.slice(el.selectionStart!, el.selectionEnd!)])
    expect(value).toMatch(/\/s\/[\w-]+$/)
    expect(selected).toBe(value)
    await page.keyboard.press('ControlOrMeta+c')
    await onTop(page, t('en', 'share.link_copied'))
    await page.getByRole('dialog').getByRole('button', { name: t('en', 'preview.close') }).click()
    expect(await pasted(page)).toBe(value)
  })
})

test('the clipboard is allowed: the link is written through the Clipboard API', async () => {
  const page = await open(server.url, {
    permissions: ['clipboard-read', 'clipboard-write'],
    // if the API were not used, the copy command would not rescue it
    init: () => (document.execCommand = () => false),
  })
  const { dialog, link } = await shareDialog(page, server.url)
  await page.evaluate(() => navigator.clipboard.writeText('nothing was copied'))
  await dialog.getByRole('button', { name: t('en', 'share.copy_link') }).click()
  await onTop(page, t('en', 'share.link_copied'))
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link)
})
