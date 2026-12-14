// R-093 password-confirmed Google link, in a real browser against the real server with the Google endpoints stubbed:
// the 409 OAUTH_EMAIL_UNVERIFIED_LINK opens the dialog, a wrong password shows an inline error and keeps the dialog,
// the right one signs in. The Firebase popup is replaced by patching the lazily loaded SDK chunk (signInWithPopup).
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import type { Browser, BrowserContext, Page, Route } from 'playwright-core'
import { LOCALES, translate, type Locale } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { launch, startServer, USER_PASSWORD, type Server } from './harness'
import { shot } from './media'
import { register } from './photos_data'

let server: Server
let browser: Browser

beforeAll(async () => {
  server = await startServer()
  browser = await launch()
  await register(server.url, 'alice', USER_PASSWORD)
})
afterAll(async () => {
  await browser?.close()
  server?.stop()
})

const t = (locale: Locale, key: MessageKey, params?: Record<string, string>) => translate(locale, key, params)
const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

/** Replaces the Google popup with an instant fake ID token: appends an assignment to the SDK chunk, whose exported name is read from its own export list. */
async function fakePopup(ctx: BrowserContext): Promise<void> {
  await ctx.route('**/assets/index.esm-*.js', async (route) => {
    const source = await (await route.fetch()).text()
    const local = /(\w+) as signInWithPopup/.exec(source)?.[1]
    if (!local) return route.continue()
    await route.fulfill({ contentType: 'text/javascript', body: `${source}\n${local}=async()=>({user:{getIdToken:async()=>'fake-id-token'}});` })
  })
}

async function open(locale: Locale): Promise<{ ctx: BrowserContext; page: Page; confirms: string[] }> {
  const ctx = await browser.newContext({ locale, viewport: { width: 1280, height: 800 } })
  ctx.setDefaultTimeout(15_000)
  await fakePopup(ctx)
  const confirms: string[] = []
  await ctx.route('**/api/v1/auth/providers', (r) => json(r, 200, { data: { status: 'available', providers: ['google'] } }))
  await ctx.route('**/api/v1/auth/firebase/config', (r) => json(r, 200, { data: { project_id: 'p', api_key: 'k', auth_domain: 'p.firebaseapp.com', app_id: 'a' } }))
  await ctx.route('**/api/v1/auth/firebase/login', (r) =>
    json(r, 409, { error: { code: 'OAUTH_EMAIL_UNVERIFIED_LINK', message: 'confirm', link_token: 'proof-1', expires_at: '2099-01-01T00:00:00Z', email: 'alice@example.test' } }),
  )
  await ctx.route('**/api/v1/auth/firebase/link-confirm', async (r) => {
    const { link_token, password } = r.request().postDataJSON() as { link_token: string; password: string }
    confirms.push(`${link_token}:${password}`)
    if (password !== USER_PASSWORD) return json(r, 401, { error: { code: 'UNAUTHORIZED', message: 'wrong password' } })
    // Success is answered with a real login of the same account, so the browser really holds a session afterwards.
    const real = await fetch(`${server.url}/api/v1/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier: 'alice@example.test', password }) })
    await r.fulfill({ status: 200, contentType: 'application/json', headers: { 'set-cookie': real.headers.getSetCookie().join('\n') }, body: await real.text() })
  })
  return { ctx, page: await ctx.newPage(), confirms }
}

describe.each(LOCALES)('Google link dialog (%s)', (locale) => {
  test('wrong password stays inline in the dialog, the right one signs in', async () => {
    const { ctx, page, confirms } = await open(locale)
    await page.goto(server.url + '/signin')
    await page.getByRole('button', { name: t(locale, 'oauth.continue_google') }).click()

    const dialog = page.getByRole('dialog')
    await dialog.getByText(t(locale, 'oauth.link.body', { email: 'alice@example.test' })).waitFor()
    await shot(page, `link-dialog-${locale}`, 'R-093')

    await dialog.locator('input').fill('not-the-password')
    await dialog.getByRole('button', { name: t(locale, 'oauth.link.link') }).click()
    await dialog.getByText(t(locale, 'oauth.link.wrong_password')).waitFor()
    expect(page.url()).toContain('/signin')
    expect(await dialog.locator('input').inputValue()).toBe('')

    await dialog.locator('input').fill(USER_PASSWORD)
    await dialog.getByRole('button', { name: t(locale, 'oauth.link.link') }).click()
    await page.waitForURL((u) => !u.pathname.startsWith('/signin'))
    expect(await dialog.count()).toBe(0)
    expect(confirms).toEqual(['proof-1:not-the-password', `proof-1:${USER_PASSWORD}`])
    await ctx.close()
  })
})
