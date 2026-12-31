// B-027 Over plain HTTP a browser opens at most 6 connections to the box, for all its tabs together. A hidden tab holds no
// live-event connection, so any number of tabs load, and it catches up when it is shown. Headless browsers report every
// tab as visible, so the test says which tab is hidden.
import { afterAll, beforeAll, expect, test } from 'bun:test'
import type { Page } from 'playwright-core'
import { translate } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { ENGINES, launch, startServer, USER_PASSWORD, type Server } from './harness'

const t = (key: MessageKey) => translate('en', key)
const QUICK = { timeout: 8000 }

let server: Server
beforeAll(async () => {
  server = await startServer()
})
afterAll(() => server?.stop())

/** What the browser says when the tab goes behind another one, or comes back. */
const turn = (page: Page, state: 'hidden' | 'visible') =>
  page.evaluate((to) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => to })
    document.dispatchEvent(new Event('visibilitychange'))
  }, state)

for (const engine of ENGINES) {
  test(`${engine}: eight tabs load, and a tab shown again catches up and is live`, async () => {
    const browser = await launch(engine)
    try {
      const context = await browser.newContext({ locale: 'en-US' })
      context.setDefaultTimeout(8000)
      const email = `tabs-${engine}@example.test`
      const registered = await context.request.post(`${server.url}/api/v1/auth/register`, { data: { username: `tabs${engine}`, email, password: USER_PASSWORD } })
      expect(registered.ok()).toBe(true)
      const folder = (name: string) => context.request.post(`${server.url}/api/v1/folders`, { data: { name } })
      await folder('Before')

      const tabs: Page[] = []
      for (let i = 0; i < 8; i++) {
        const before = tabs.at(-1)
        if (before) await turn(before, 'hidden')
        const page = await context.newPage()
        await page.goto(`${server.url}/files`, QUICK)
        await page.getByText('Before').first().waitFor(QUICK)
        tabs.push(page)
      }

      // The tab in front hears of a change at once; one behind does not.
      await folder('While away')
      await tabs[7].getByText('While away').first().waitFor(QUICK)
      expect(await tabs[0].getByText('While away').count()).toBe(0)

      // Shown again: what was missed is there, and it is live.
      await turn(tabs[7], 'hidden')
      await turn(tabs[0], 'visible')
      await tabs[0].getByText('While away').first().waitFor(QUICK)
      await folder('Live again')
      await tabs[0].getByText('Live again').first().waitFor(QUICK)

      // Signed out elsewhere while behind: the tab says so when it is shown.
      await turn(tabs[0], 'hidden')
      expect((await context.request.post(`${server.url}/api/v1/auth/logout`)).ok()).toBe(true)
      await turn(tabs[1], 'visible')
      await tabs[1].getByRole('button', { name: t('auth.sign_in'), exact: true }).waitFor(QUICK)
    } finally {
      await browser.close()
    }
  }, 90_000)
}
