// R-125(c): a closed dialog gives the keyboard focus back to what opened it (also a menu row's menu button), and a box that
// started without its drive serves a page that goes on by itself. Real server, Chromium and WebKit.
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { chromium, type Browser, type Locator } from 'playwright-core'
import { translate } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { ADMIN_PASSWORD, ENGINES, launch, REPO, startServer, USER_PASSWORD, type Engine, type Server } from './harness'
import { register, type Account } from './photos_data'

const t = (key: MessageKey, params?: Record<string, string | number>) => translate('en', key, params)

let server: Server
let alice: Account
const browsers = new Map<Engine, Browser>()

beforeAll(async () => {
  server = await startServer()
  for (const engine of ENGINES) browsers.set(engine, await launch(engine))
  alice = await register(server.url, 'alice', USER_PASSWORD)
  await register(server.url, 'bob', USER_PASSWORD)
}, 60_000)

afterAll(async () => {
  for (const browser of browsers.values()) await browser.close()
  server?.stop()
})

// By keyboard: WebKit does not focus a button that is clicked, so only then is there a focus to give back.
const press = async (target: Locator) => {
  await target.focus()
  await target.press('Enter')
}

test('on a plain http host name, where there is no Clipboard API, a reset link is copied from inside its dialog', async () => {
  const browser = await chromium.launch({ headless: true, args: ['--host-resolver-rules=MAP box.test 127.0.0.1'] })
  try {
    const ctx = await browser.newContext({ locale: 'en-US' })
    const page = await ctx.newPage()
    const url = server.url.replace('127.0.0.1', 'box.test')
    await page.goto(`${url}/signin`)
    await page.locator('#identifier').fill(alice.email)
    await page.locator('input[type=password]').fill(USER_PASSWORD)
    await page.locator('input[type=password]').press('Enter')
    await page.waitForURL('**/files**')
    await page.goto(`${url}/admin`)
    await page.locator('.au-state input').fill(ADMIN_PASSWORD)
    await page.locator('.au-state input').press('Enter')
    expect(await page.evaluate(() => navigator.clipboard)).toBeUndefined()
    await press(page.getByRole('button', { name: t('ad.more', { name: 'bob' }) }))
    await press(page.getByRole('menuitem', { name: t('ad.reset') }))
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: t('admin.acct.create') }).click()
    const link = await dialog.locator('code').textContent()
    await dialog.getByRole('button', { name: t('share.copy_link') }).click()
    await page.getByText(t('share.link_copied')).waitFor()
    // Paste into a field of the same dialog to see what reached the clipboard.
    await dialog.evaluate((element) => element.appendChild(document.createElement('textarea')).focus())
    await page.keyboard.press('ControlOrMeta+v')
    expect(await dialog.locator('textarea').inputValue()).toBe(link!)
  } finally {
    await browser.close()
  }
}, 60_000)

describe.each(ENGINES)('%s', (engine) => {
  test('the focus returns to the opener when a dialog closes', async () => {
    const ctx = await browsers.get(engine)!.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 } })
    const page = await ctx.newPage()
    await ctx.request.post(`${server.url}/api/v1/auth/login`, { data: { identifier: alice.email, password: USER_PASSWORD } })
    const focused = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '')

    // A menu row opens it: the row is gone, the menu button gets the focus.
    await page.goto(`${server.url}/admin`)
    await page.locator('.au-state input').fill(ADMIN_PASSWORD)
    await page.locator('.au-state input').press('Enter')
    const more = t('ad.more', { name: 'bob' })
    await press(page.getByRole('button', { name: more }))
    await press(page.getByRole('menuitem', { name: t('ad.reset') }))
    await page.getByRole('dialog').waitFor()
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    expect(await focused()).toBe(more)

    // A button opens it.
    await page.route('**/api/v1/update', async (route) => {
      const response = await route.fetch()
      const { data } = (await response.json()) as { data: object }
      await route.fulfill({ json: { data: { ...data, enabled: true, available: { version: '9.9.9', notes_url: '', size: 1 } } } })
    })
    await page.goto(`${server.url}/update`)
    await press(page.getByRole('button', { name: t('up.install') }))
    await press(page.getByRole('alertdialog').getByRole('button', { name: t('files.cancel') }))
    await page.getByRole('alertdialog').waitFor({ state: 'hidden' })
    expect(await focused()).toBe(t('up.install'))
    await ctx.close()
  })

  test('a box without its drive shows a page that continues by itself', async () => {
    const box = await boxWithoutDrive()
    const ctx = await browsers.get(engine)!.newContext({ locale: 'en-US' })
    const page = await ctx.newPage()
    try {
      await page.goto(`${box.url}/register`)
      await page.getByRole('heading', { name: t('files.error_drive.title') }).waitFor()
      box.plugIn()
      // Nothing is pressed: the box finds the drive within 5 s, the page asks within another 5.
      await page.getByRole('heading', { name: t('auth.register.title') }).waitFor({ timeout: 20_000 })
      expect(new URL(page.url()).pathname).toBe('/register')
    } finally {
      await ctx.close()
      box.stop()
    }
  }, 60_000)
})

/** An installed box (it has `current` in its update root) with no drive: it serves the pages and waits. */
async function boxWithoutDrive() {
  const dir = mkdtempSync(join(tmpdir(), 'ch-nodrive-'))
  for (const name of ['volumes', 'update/versions/0']) mkdirSync(join(dir, name), { recursive: true })
  symlinkSync('versions/0', join(dir, 'update/current'))
  const probe = Bun.listen({ hostname: '127.0.0.1', port: 0, socket: { data() {} } })
  const port = probe.port
  probe.stop(true)
  const child: ChildProcess = spawn(join(REPO, 'target/debug/cloud_home'), [], {
    cwd: dir,
    stdio: 'ignore',
    env: {
      PATH: process.env.PATH ?? '',
      SERVER_HOST: '127.0.0.1',
      SERVER_PORT: String(port),
      JWT_SECRET: 'e2e-throwaway-jwt-secret',
      VOLUMES_WATCH_PATH: join(dir, 'volumes'),
      LOG_DIR: join(dir, 'logs'),
      UPDATE_ROOT: join(dir, 'update'),
    },
  })
  const url = `http://127.0.0.1:${port}`
  for (let tries = 0; (await fetch(`${url}/api/v1/auth/me`).then((r) => r.status, () => 0)) !== 503; tries++) {
    if (tries > 100) throw new Error('the waiting box did not answer')
    await Bun.sleep(100)
  }
  return {
    url,
    // A folder on the local disk in the watched folder is what the box takes for a mounted drive.
    plugIn: () => mkdirSync(join(dir, 'volumes/Disk')),
    stop() {
      child.kill()
      rmSync(dir, { recursive: true, force: true })
    },
  }
}
