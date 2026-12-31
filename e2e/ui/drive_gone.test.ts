// B-024 The web app while the data drive is gone, against the real server. The drive "goes away" by renaming its data
// folder, as tests/api_http.rs does, so no disk image is needed: the box answers 503 DRIVE_UNAVAILABLE until it is back.
import { afterAll, beforeAll, expect, test } from 'bun:test'
import { createHash, randomBytes } from 'node:crypto'
import { renameSync } from 'node:fs'
import { join } from 'node:path'
import type { Browser, BrowserContext, Page } from 'playwright-core'
import { translate } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { launch, startServer, USER_PASSWORD, type Server } from './harness'
import { shot } from './media'

const t = (key: MessageKey) => translate('en', key)
const EMAIL = 'drive-gone@example.test'
// Longer than the drive monitor's 5 s and the app's 5 s retries together.
const BACK = { timeout: 30_000 }

let server: Server
let browser: Browser
const contexts: BrowserContext[] = []

beforeAll(async () => {
  server = await startServer()
  browser = await launch()
})
afterAll(async () => {
  for (const context of contexts) await context.close()
  await browser?.close()
  server?.stop()
})

async function context(): Promise<BrowserContext> {
  const made = await browser.newContext({ locale: 'en-US', viewport: { width: 390, height: 844 }, hasTouch: true })
  made.setDefaultTimeout(15_000)
  contexts.push(made)
  return made
}

const drive = (from: string, to: string) => renameSync(join(server.dir, 'drive', from), join(server.dir, 'drive', to))
/** A move within the app: no page load, so no new session check. */
const navigate = (page: Page, path: string) =>
  page.evaluate((to) => {
    history.pushState({}, '', to)
    dispatchEvent(new PopStateEvent('popstate'))
  }, path)
const gone = (page: Page) => page.getByRole('heading', { name: t('files.error_drive.title') })

test('the app says the drive is gone, and picks up again when it is back, without signing anybody out', async () => {
  const signedIn = await context()
  const registered = await signedIn.request.post(`${server.url}/api/v1/auth/register`, {
    data: { username: 'drivegone', email: EMAIL, password: USER_PASSWORD },
  })
  expect(registered.ok()).toBe(true)
  const made = await signedIn.request.post(`${server.url}/api/v1/folders`, { data: { name: 'Holiday plans' } })
  const folder = ((await made.json()) as { data: { id: string } }).data
  const shared = await signedIn.request.post(`${server.url}/api/v1/shares`, { data: { file_id: folder.id, expires_at: null, recipient_ids: [] } })
  const { token } = ((await shared.json()) as { data: { token: string } }).data

  const open = await signedIn.newPage()
  await open.goto(`${server.url}/files`)
  await open.getByText('Holiday plans').first().waitFor()
  const inApp = await signedIn.newPage()
  await inApp.goto(`${server.url}/files`)
  await inApp.getByText('Holiday plans').first().waitFor()
  const visitor = await context()
  // Two more that are open, to be moved within the app while the drive is gone.
  const albums = await signedIn.newPage()
  await albums.goto(`${server.url}/photos`)
  const devices = await signedIn.newPage()
  await devices.goto(`${server.url}/settings`)
  await devices.getByText(EMAIL).first().waitFor()
  const signIn = await visitor.newPage()
  await signIn.goto(`${server.url}/signin`)
  await signIn.getByLabel(t('auth.identifier')).fill(EMAIL)
  await signIn.getByLabel(t('auth.password'), { exact: true }).fill(USER_PASSWORD)

  drive('cloud_home_data', 'pulled')
  // The box notices within one round of its drive monitor.
  while ((await signedIn.request.get(`${server.url}/api/v1/files`)).status() !== 503) await Bun.sleep(200)

  // A file picked now waits, and says why.
  const content = randomBytes(1 << 20)
  await open.locator('input[type=file]:not([webkitdirectory])').first().setInputFiles({ name: 'waiting.bin', mimeType: 'application/octet-stream', buffer: content })
  await open.getByText(t('upload.paused.drive')).first().waitFor()
  await shot(open, 'upload-paused', 'B-024')

  // So does a page that was open and is moved within the app.
  await inApp.getByText('Holiday plans').first().dblclick()
  await gone(inApp).waitFor()
  await navigate(albums, '/photos/albums')
  await gone(albums).waitFor()
  await navigate(devices, '/settings/devices')
  await gone(devices).waitFor()
  await inApp.getByRole('button', { name: t('retry'), exact: true }).waitFor()

  // Signing in says so too.
  const submit = signIn.getByRole('button', { name: t('auth.sign_in'), exact: true })
  await submit.click()
  await signIn.getByText(t('error.DRIVE_UNAVAILABLE')).waitFor()

  // Pages opened now, signed in or not, show the drive-missing state alone.
  const fresh = await signedIn.newPage()
  await fresh.goto(`${server.url}/settings`)
  await gone(fresh).waitFor()
  const link = await (await context()).newPage()
  await link.goto(`${server.url}/s/${token}`)
  await gone(link).waitFor()
  await shot(link, 'share-gone', 'B-024')

  let probes = 0
  inApp.on('request', (request) => {
    if (request.url().endsWith('/api/v1/auth/me')) probes += 1
  })
  drive('pulled', 'cloud_home_data')

  // By itself: the pages opened while it was gone, and the waiting upload.
  await fresh.getByText(EMAIL).first().waitFor(BACK)
  await link.getByRole('heading', { name: 'Holiday plans' }).waitFor(BACK)
  await open.getByText(t('upload.title.done')).first().waitFor(BACK)
  expect(new URL(open.url()).pathname).toBe('/files')
  expect(new URL(fresh.url()).pathname).toBe('/settings')

  const list = (await (await signedIn.request.get(`${server.url}/api/v1/files`)).json()) as { data: { items: { id: string; name: string }[] } }
  const sent = list.data.items.filter((item) => item.name.startsWith('waiting'))
  expect(sent.map((item) => item.name)).toEqual(['waiting.bin'])
  const stored = await (await signedIn.request.get(`${server.url}/api/v1/files/${sent[0].id}/download`)).body()
  expect(createHash('sha256').update(stored).digest('hex')).toBe(createHash('sha256').update(content).digest('hex'))

  // So do the pages that were open and were moved within the app: nobody presses anything.
  for (const page of [inApp, albums, devices]) await gone(page).waitFor({ state: 'detached', ...BACK })
  expect(new URL(inApp.url()).pathname).toBe(`/files/${folder.id}`)
  // The folder's path, which could not be read without the drive either.
  await inApp.getByRole('navigation').getByText('Holiday plans').first().waitFor()
  await inApp.screenshot({ path: '../../design/.scratch/B-025-back.png' })
  expect(new URL(albums.url()).pathname).toBe('/photos/albums')
  await devices.getByText(t('devices.this')).first().waitFor()

  // Once the drive is there nothing goes on asking.
  const asked = probes
  await Bun.sleep(12_000)
  expect(probes).toBe(asked)

  // And signing in works with what was typed before.
  await submit.click()
  await signIn.waitForURL((url) => !url.pathname.startsWith('/signin'))
}, 120_000)
