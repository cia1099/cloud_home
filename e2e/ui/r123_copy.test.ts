// R-123: every copy button of the app, with the browser's clipboard allowed, denied and missing (a plain http host
// name: not a secure context, `navigator.clipboard` does not exist). What reached the clipboard is proved by reading or
// pasting it, and the message must be on top, also above an open dialog or the photo viewer. When nothing can copy, the
// text is left selected with the keys to press, readable above whatever is open.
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

/** A person can read it where it is: inside the window, and nothing, no dialog and no backdrop, lies over it. */
async function readable(message: Locator) {
  await message.waitFor()
  await message.page().waitForTimeout(250) // its entrance
  const hit = await message.evaluate((el) => {
    el.scrollIntoView({ block: 'nearest' })
    const r = el.getBoundingClientRect()
    const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    return { covered: !el.contains(top), inside: r.x >= 0 && r.y >= 0 && r.right <= innerWidth && r.bottom <= innerHeight }
  })
  expect(hit).toEqual({ covered: false, inside: true })
}

const onTop = (page: Page, text: string) => readable(page.locator('.toast').filter({ hasText: text }))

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

/** A copy button on its screen, ready to be pressed: what it must put on the clipboard and what it then says. */
interface Target {
  button: Locator
  expected: string
  done: string
}

const chatCopy = (page: Page, what: 'chat.bot' | 'chat.code' | 'chat.msg' | 'chat.line_account') => page.getByRole('button', { name: t('en', 'chat.copy', { what: t('en', what) }) })

async function connect(page: Page, base: string, app: 'telegram' | 'line'): Promise<void> {
  await stubMe(page, app === 'telegram' ? [meApp('telegram'), meApp('line')] : [linkedApp('telegram'), meApp('line')])
  await page.goto(`${base}/settings/chat/${app}`)
}

async function admin(page: Page, base: string) {
  await page.goto(`${base}/admin`)
  await page.locator('.au-state input').fill(ADMIN_PASSWORD)
  await page.locator('.au-state input').press('Enter')
}

async function homeAddress(page: Page, base: string, at: number): Promise<Target> {
  await page.goto(`${base}/admin`)
  const line = page.locator('.au-addr').nth(at)
  await line.waitFor()
  const shown = (await line.locator('code').innerText()).replace(/\s/g, '')
  expect(shown).toStartWith('http://')
  return { button: line.getByRole('button', { name: t('en', 'ad.copy') }), expected: shown, done: t('en', 'ad.copied') }
}

async function resetLink(base: string): Promise<string> {
  const headers = { 'x-admin-password': ADMIN_PASSWORD }
  const users = (await (await api(server.url, '/admin/users', { headers })).json()) as { data: { items: { id: string; username: string }[] } }
  const id = users.data.items.find((u) => u.username === 'copy-owner')!.id
  const made = await api(server.url, `/admin/users/${id}/reset-link`, { method: 'POST', headers })
  expect(made.status).toBeLessThan(300)
  const { data } = (await made.json()) as { data: Record<string, string> }
  return `${base}${new URL(data.url ?? data.link, base).pathname}`
}

interface Button {
  name: string
  /** The box whose Administration is off. */
  off?: boolean
  phone?: boolean
  /** Runs in the page before anything else. */
  init?: () => void
  reach: (page: Page, base: string) => Promise<Target>
}

const shareButton = async (page: Page, base: string): Promise<Target> => {
  const { dialog, link } = await shareDialog(page, base)
  expect(link).toStartWith(`${base}/s/`)
  return { button: dialog.getByRole('button', { name: t('en', 'share.copy_link') }), expected: link, done: t('en', 'share.link_copied') }
}

const BUTTONS: Button[] = [
  { name: 'share dialog (desktop)', reach: shareButton },
  { name: 'share dialog (phone)', phone: true, reach: shareButton },
  {
    name: 'a row of Shared by You',
    reach: async (page, base) => {
      const { link } = await shareDialog(page, base)
      await page.goto(`${base}/shared`)
      return { button: page.getByRole('button', { name: `${t('en', 'share.copy_link')}: packing.txt` }).first(), expected: link, done: t('en', 'share.link_copied') }
    },
  },
  {
    name: 'Pair an Administrator (dialog)',
    reach: async (page, base) => {
      // chat_stub's openAdmin asks the server from Node, which does not know box.test: the two chat endpoints are enough here
      await page.route('**/api/v1/admin/chat', (route) => route.fulfill({ json: { data: adminChat(adminApp('telegram'), adminApp('line')) } }))
      await page.route('**/api/v1/admin/chat/pairing', (route) =>
        route.fulfill({ json: { data: { app: 'line', code: 'Q8W3ER5T', expires_at: new Date(Date.now() + 600_000).toISOString(), bot_username: 'cloudhome-demo', friend_link: FRIEND, link: PAIR_SEND } } }),
      )
      await admin(page, base)
      await page.getByRole('button', { name: `${t('en', 'ad.chat_pair')} (LINE)` }).click()
      const button = page.getByRole('dialog').getByRole('button', { name: t('en', 'chat.copy', { what: t('en', 'ad.pd_message') }) })
      return { button, expected: '/pair Q8W3ER5T', done: t('en', 'chat.copied') }
    },
  },
  {
    name: 'a password reset link (dialog)',
    reach: async (page, base) => {
      await admin(page, base)
      await page.getByRole('button', { name: t('en', 'ad.more', { name: 'copy-owner' }) }).click()
      await page.getByRole('menuitem', { name: t('en', 'ad.reset') }).click()
      const dialog = page.getByRole('dialog')
      await dialog.getByRole('button', { name: t('en', 'admin.acct.create') }).click()
      const expected = (await dialog.locator('code').textContent())!
      return { button: dialog.getByRole('button', { name: t('en', 'share.copy_link') }), expected, done: t('en', 'share.link_copied') }
    },
  },
  {
    name: 'Administration off: the line for .env',
    off: true,
    reach: async (page, base) => {
      await page.goto(`${base}/admin`)
      return { button: page.locator('.au-code').getByRole('button', { name: t('en', 'ad.copy') }), expected: 'ADMIN_PASSWORD=', done: t('en', 'ad.copied') }
    },
  },
  ...[0, 1].map((at): Button => ({ name: `Administration off: home address ${at + 1}`, off: true, reach: (page, base) => homeAddress(page, base, at) })),
  ...(['chat.bot', 'chat.code', 'chat.msg'] as const).map((what): Button => ({
    name: `Telegram connect: ${what}`,
    reach: async (page, base) => {
      await connect(page, base, 'telegram')
      const shown = chatCopy(page, what)
      await shown.waitFor()
      const expected = { 'chat.bot': '@cloudhome_demo_bot', 'chat.code': 'K7M2QX4P', 'chat.msg': '/start K7M2QX4P' }[what]
      return { button: shown, expected, done: t('en', 'chat.copied') }
    },
  })),
  ...(['chat.code', 'chat.line_account'] as const).map((what): Button => ({
    name: `LINE connect: ${what}`,
    reach: async (page, base) => {
      await connect(page, base, 'line')
      const expected = { 'chat.code': 'K7M2QX4P', 'chat.line_account': '@cloudhome-demo' }[what]
      return { button: chatCopy(page, what), expected, done: t('en', 'chat.copied') }
    },
  })),
  {
    name: 'the note inside a chat app’s browser, on a reset link',
    init: () => Object.assign(window, { TelegramWebviewProxy: {} }),
    reach: async (page, base) => {
      const link = await resetLink(base)
      await page.goto(link)
      return { button: page.locator('.inapp-note').getByRole('button', { name: t('en', 'reset.inapp_copy') }), expected: link, done: t('en', 'reset.inapp_copied') }
    },
  },
  {
    name: 'the place name in the photo viewer',
    reach: async (page, base) => {
      await page.goto(`${base}/photos`)
      await page.locator('.ph[role="option"]').first().dblclick()
      const viewer = page.locator('.lightbox')
      await viewer.waitFor()
      await page.keyboard.press('i')
      const name = (await viewer.locator('.mp-nmb').innerText()).split('\n').map((s) => s.trim()).filter(Boolean)
      return { button: viewer.getByRole('button', { name: t('en', 'lb.copy_place') }), expected: name.join(', '), done: t('en', 'lb.place_copied') }
    },
  },
]

const baseOf = (button: Button) => (button.off ? closed.url : server.url)

describe('the clipboard is missing (plain http, not localhost)', () => {
  test.each(BUTTONS.map((b) => [b.name, b] as const))('%s: copied, and the message is on top', async (_, which) => {
    const base = box(baseOf(which))
    const page = await open(base, { phone: which.phone, init: which.init })
    const { button, expected, done } = await which.reach(page, base)
    await spoil(page)
    await button.click()
    await onTop(page, done)
    if (which.name.startsWith('share dialog')) await shot(page, `copy-in-dialog-plain-http-${which.phone ? 'phone' : 'desktop'}`, SUB)
    expect(await pasted(page)).toBe(expected)
  }, 60_000)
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

const selection = (page: Page) =>
  page.evaluate(() => {
    const field = document.activeElement as HTMLInputElement
    return field.value?.slice(field.selectionStart!, field.selectionEnd!)
  })

describe('the clipboard is denied (NotAllowedError)', () => {
  test('the copy command does it: the message says copied and the link is on the clipboard', async () => {
    const page = await open(server.url, { init: refuse })
    const { button, expected, done } = await shareButton(page, server.url)
    await spoil(page)
    await button.click()
    await onTop(page, done)
    expect(await pasted(page)).toBe(expected)
  })

  test.each(BUTTONS.map((b) => [b.name, b] as const))('%s: nothing can copy, so the text is left selected with the keys to press', async (_, which) => {
    const base = baseOf(which)
    const page = await open(base, { phone: which.phone, init: which.init })
    await page.context().addInitScript(refuseBoth)
    const { button, expected, done } = await which.reach(page, base)
    await spoil(page)
    await button.click()
    const how = page.getByRole('status').filter({ hasText: which.phone ? t('en', 'copy.touch') : t('en', process.platform === 'darwin' ? 'copy.cmd' : 'copy.ctrl') })
    await readable(how)
    expect(await page.locator('.toast').count()).toBe(0)
    expect(await selection(page)).toBe(expected)
    if (which.name.startsWith('share dialog')) await shot(page, `copy-denied-${which.phone ? 'phone' : 'desktop'}`, SUB)
    // the person presses the keys: it is copied, and the message now says so
    await page.keyboard.press('ControlOrMeta+c')
    await onTop(page, done)
    await how.waitFor({ state: 'detached' })
    expect(await pasted(page)).toBe(expected)
  }, 60_000)
})

describe('the clipboard is allowed', () => {
  test.each(BUTTONS.map((b) => [b.name, b] as const))('%s: written through the Clipboard API', async (_, which) => {
    const base = baseOf(which)
    // if the API were not used, the copy command would not rescue it
    const page = await open(base, { phone: which.phone, init: which.init, permissions: ['clipboard-read', 'clipboard-write'] })
    await page.context().addInitScript(() => (document.execCommand = () => false))
    const { button, expected, done } = await which.reach(page, base)
    await page.evaluate(() => navigator.clipboard.writeText('nothing was copied'))
    await button.click()
    await onTop(page, done)
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expected)
  }, 60_000)
})
