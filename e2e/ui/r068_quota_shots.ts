// Pictures of the R-068 LINE allowance screens (Settings -> Chat Apps warning callout, Administration quota card) on a throwaway box with
// the chat endpoints stubbed (chat_stub.ts). Placeholder data only. Usage: E2E_MEDIA_DIR=<dir> bun e2e/ui/r068_quota_shots.ts
import type { Page } from 'playwright-core'
import { adminApp, adminChat, linkedApp, openAdmin, signedIn, stubMe, t, type MeApp, type Quota, type View } from './chat_stub'
import { launch, startServer, USER_PASSWORD } from './harness'
import { shot, shotElement } from './media'
import { register } from './photos_data'

if (!process.env.E2E_MEDIA_DIR) throw new Error('set E2E_MEDIA_DIR')
const quota: Quota & { reserve: number } = { state: 'known', limit: 200, used: 164, remaining: 36, warn_at: 160, reserve: 6, reserve_at: 194, resets_at: '2027-01-01', updated_at: '2026-12-25T09:00:00Z' }
const line = (level: 'low' | 'used_up'): MeApp => ({ ...linkedApp('line'), quota_warning: { level, resets_at: '2027-01-01' } }) as MeApp

const server = await startServer()
const browser = await launch()
const contexts: Awaited<ReturnType<typeof browser.newContext>>[] = []
try {
  const me = await register(server.url, 'r068-quota', USER_PASSWORD)
  const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth || [...document.querySelectorAll('.callout, .au-quota')].some((e) => e.scrollWidth > e.clientWidth))
  const views: [string, View][] = [
    ['desktop-light-en', {}],
    ['phone-dark-en', { phone: true, scheme: 'dark' }],
    ['desktop-light-zh-Hans', { locale: 'zh-Hans' }],
  ]
  for (const [name, v] of views) {
    for (const level of ['low', 'used_up'] as const) {
      const page = await signedIn(browser, contexts, server.url, me.email, v)
      await stubMe(page, [linkedApp('telegram'), line(level)])
      await page.goto(`${server.url}/settings/chat`)
      await page.locator('.chat-app-quota').waitFor()
      console.log(name, level, 'overflow', await overflow(page), JSON.stringify(await page.locator('.chat-app-quota').innerText()))
      await shot(page, `settings-chat-apps-warning-${level.replace('_', '-')}-${name}`, 'r068-quota')
    }
    const page = await signedIn(browser, contexts, server.url, me.email, v)
    await openAdmin(page, server.url, v.locale ?? 'en', adminChat(adminApp('telegram'), adminApp('line', { quota })))
    const card = page.locator('section.au-quota')
    await card.getByRole('heading', { name: t(v.locale ?? 'en', 'ad.q_title') }).waitFor()
    console.log(name, 'admin overflow', await overflow(page), JSON.stringify(await card.innerText()))
    await shotElement(card, `admin-quota-card-164-of-200-${name}`, 'r068-quota')
  }
} finally {
  for (const c of contexts) await c.close().catch(() => undefined)
  await browser.close()
  server.stop()
}
