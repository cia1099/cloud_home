// R-125(c) pictures of the Drive, Shared, Trash and public pages that r125_layout.test.ts does not photograph.
// Run from e2e/ui: E2E_MEDIA_DIR=../../reports/media bun r125_shots.ts
import type { Page } from 'playwright-core'
import { launch, startServer, USER_PASSWORD } from './harness'
import { shot } from './media'
import { makePdf } from './pdf'
import { api, folder, register, upload, type Account } from './photos_data'

const server = await startServer()
const browser = await launch('chromium')
try {
  const alice = await register(server.url, 'alice', USER_PASSWORD)
  const bob = await register(server.url, 'bob', USER_PASSWORD)
  const share = async (body: Record<string, unknown>): Promise<string> => {
    const response = await api(server.url, '/shares', { method: 'POST', token: alice.token, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    return ((await response.json()) as { data: { token: string } }).data.token
  }
  const directory = (await (await api(server.url, '/users/directory', { token: alice.token })).json()) as { data: { items: { id: string }[] } }
  const bobId = directory.data.items[0].id
  const trip = await folder(server.url, alice, 'Kyoto trip')
  await upload(server.url, alice, 'plan.md', Buffer.from('# List\n\n- Stove\n- Pan\n- [ ] Tent\n- [x] Map\n'), 'text/markdown', trip)
  const manual = await upload(server.url, alice, 'manual.pdf', makePdf(['First page', 'Second page']), 'application/pdf')
  const notes = await upload(server.url, alice, 'notes.txt', Buffer.from('x'), 'text/plain')
  const old = await upload(server.url, alice, 'old.txt', Buffer.from('x'), 'text/plain')
  const pdfToken = await share({ file_id: manual })
  const inSixDays = new Date(Date.now() + 6 * 86_400_000).toISOString()
  await share({ file_id: notes, expires_at: inSixDays })
  await share({ file_id: trip, recipient_ids: [bobId] })
  await share({ file_id: notes, recipient_ids: [bobId], expires_at: inSixDays })
  await api(server.url, `/files/${old}`, { method: 'DELETE', token: alice.token })

  interface Options {
    lang?: string
    dark?: boolean
    act?: (page: Page) => Promise<unknown>
  }
  async function picture(name: string, who: Account | null, width: number, path: string, o: Options = {}): Promise<void> {
    const ctx = await browser.newContext({ locale: o.lang ?? 'en-US', viewport: { width, height: 800 }, colorScheme: o.dark ? 'dark' : 'light' })
    ctx.setDefaultTimeout(8000)
    await ctx.addInitScript(() => localStorage.setItem('ch.hint.slide', '1'))
    if (who) await ctx.request.post(server.url + '/api/v1/auth/login', { data: { identifier: who.email, password: USER_PASSWORD } })
    const page = await ctx.newPage()
    await page.goto(server.url + path)
    await page.waitForTimeout(1200)
    await o.act?.(page)
    await shot(page, name, 'R-125')
    await ctx.close()
  }
  await picture('public-pdf-1280', null, 1280, `/s/${pdfToken}`)
  await picture('public-pdf-390-dark', null, 390, `/s/${pdfToken}`, { dark: true })
  await picture('public-gone-390-hant', null, 390, '/s/nothing', { lang: 'zh-TW' })
  await picture('shared-by-390', alice, 390, '/shared')
  await picture('shared-with-800', bob, 800, '/shared?tab=with')
  await picture('trash-390', alice, 390, '/trash')
  await picture('trash-1680-dark-hans', alice, 1680, '/trash', { lang: 'zh-CN', dark: true })
  await picture('drive-selected-800', alice, 800, '/files', { act: (page) => page.locator('.tile', { hasText: 'notes.txt' }).click() })
  await picture('drive-selected-390-dark-hant', alice, 390, '/files', { lang: 'zh-TW', dark: true, act: (page) => page.locator('.tile .tick').first().click() })
  await picture('share-dialog-1280', alice, 1280, '/files', {
    act: async (page) => {
      await page.locator('.tile', { hasText: 'manual.pdf' }).click()
      await page.locator('.selbar .abtn[title="Share"]').click()
    },
  })
  await picture('markdown-1280', bob, 1280, '/shared?tab=with', {
    act: async (page) => {
      await page.getByRole('link', { name: 'Kyoto trip' }).click()
      await page.getByTitle('plan.md').click()
      await page.waitForTimeout(1500)
    },
  })
} finally {
  await browser.close()
  server.stop()
}
