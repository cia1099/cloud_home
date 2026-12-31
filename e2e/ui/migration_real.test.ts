// R-120, R-121, R-128: real situations of a migration against the real server, compared file by file and byte by byte
// with the made-up tree: the box loses power or the tab closes in the middle, odd names, two tabs, sign-out, a photo
// thrown away and imported again, a time zone far from UTC, two first registrations at once.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { readdirSync, statSync } from 'node:fs'
import { connect } from 'node:net'
import { join } from 'node:path'
import type { Browser, BrowserContext, Page } from 'playwright-core'
import { translate } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { dropFiles, slowUploads } from './drop'
import { launch, startServer, USER_PASSWORD, type Server } from './harness'
import { api, baseJpegs, register, type Account } from './photos_data'

const t = (key: MessageKey) => translate('en', key)

let server: Server
let browser: Browser
let jpegs: Buffer[]
let users = 0
const contexts: BrowserContext[] = []

beforeAll(async () => {
  server = await startServer()
  browser = await launch()
  jpegs = await baseJpegs(browser)
}, 120_000)

afterAll(async () => {
  for (const context of contexts) await context.close()
  await browser?.close()
  server?.stop()
})

async function signIn(context: BrowserContext, who: Account): Promise<void> {
  expect((await context.request.post(server.url + '/api/v1/auth/login', { data: { identifier: who.email, password: USER_PASSWORD } })).status()).toBe(200)
}

async function open(path = '/files', timezoneId = 'Europe/Berlin'): Promise<{ page: Page; who: Account; context: BrowserContext }> {
  const who = await register(server.url, `real${++users}`, USER_PASSWORD)
  const context = await browser.newContext({ locale: 'en-US', timezoneId, viewport: { width: 1280, height: 800 } })
  contexts.push(context)
  context.setDefaultTimeout(30_000)
  await signIn(context, who)
  return { page: await show(context, path), who, context }
}

/** Sign Out in the side bar of a desktop window. */
async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: t('auth.sign_out'), exact: true }).click()
  await page.waitForURL('**/signin**')
}

async function show(context: BrowserContext, path: string): Promise<Page> {
  const page = await context.newPage()
  await page.goto(server.url + path)
  await page.locator('.fpage h1').waitFor()
  return page
}

type Tree = Record<string, Buffer>

const drop = (page: Page, tree: Tree, folders: string[] = []) =>
  dropFiles(
    page,
    [...Object.entries(tree).map(([path, bytes]) => ({ path, content: bytes.toString('base64') })), ...folders.map((path) => ({ path: `${path}/`, content: '' }))],
    Date.UTC(2019, 2, 5, 12),
  )

interface Item {
  id: string
  name: string
  file_type: 'file' | 'folder'
}

/** Every file of the drive (path → id) and every folder (path ending in a slash → id). */
async function items(who: Account, parent: string | null = null, prefix = ''): Promise<[string, string][]> {
  const response = await api(server.url, `/files${parent ? `?parent_id=${parent}` : ''}`, { token: who.token })
  const out: [string, string][] = []
  for (const item of ((await response.json()) as { data: { items: Item[] } }).data.items) {
    const path = prefix + item.name + (item.file_type === 'folder' ? '/' : '')
    out.push([path, item.id])
    if (item.file_type === 'folder') out.push(...(await items(who, item.id, path)))
  }
  return out
}

/** What the box holds: path → SHA-1 of the downloaded bytes. A path listed twice shows up as `path #2`. */
async function box(who: Account): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  for (const [path, id] of await items(who)) {
    if (path.endsWith('/')) continue
    const response = await api(server.url, `/files/${id}/download`, { token: who.token })
    expect(response.status).toBe(200)
    out[path in out ? `${path} #2` : path] = hash(Buffer.from(await response.arrayBuffer()))
  }
  return out
}
const hash = (bytes: Buffer) => new Bun.CryptoHasher('sha1').update(bytes).digest('hex')
const hashes = (tree: Tree) => Object.fromEntries(Object.entries(tree).map(([path, bytes]) => [path, hash(bytes)]))

const titled = (page: Page, text: string) => page.locator('section.up .up-h b', { hasText: text }).waitFor()

/** `count` files of different lengths and content, in two levels of folders. */
const work = (count: number): Tree => Object.fromEntries(Array.from({ length: count }, (_, i) => [`Work/${i % 2 ? 'odd' : 'even'}/f${i}.bin`, Buffer.alloc(20_000 + i, i + 1)]))

/** The files lying on the drive, by size, leaving out the database. */
function onDrive(dir: string): number[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return onDrive(path)
    return /\.db(-wal|-shm)?$/.test(entry.name) ? [] : [statSync(path).size]
  })
}

test('the box loses power during a folder upload and comes back: the panel goes on, nothing is lost or doubled', async () => {
  const { page, who } = await open()
  const tree = work(30)
  await slowUploads(page, 300)
  await drop(page, tree)
  await page.locator('section.up').getByText(/^\d+ of 30 files/).filter({ hasText: /^([4-9]|1\d) of/ }).waitFor()
  await server.kill()
  await titled(page, t('upload.title.paused'))
  await Bun.sleep(1000)
  await server.start()
  await titled(page, t('upload.title.done'))
  expect(await box(who)).toEqual(hashes(tree))
}, 90_000)

test('the tab closes halfway; the same folder dropped again completes it byte for byte', async () => {
  const { page, who, context } = await open()
  const tree = work(12)
  await slowUploads(page, 500)
  await drop(page, tree)
  await page.locator('section.up').getByText(/^[3-7] of 12 files/).waitFor()
  await page.close()
  const again = await show(context, '/files')
  expect(Object.keys(await box(who)).length).toBeLessThan(12)
  await drop(again, tree)
  await titled(again, t('upload.title.done'))
  expect(await box(who)).toEqual(hashes(tree))
}, 90_000)

test('odd names, a zero-byte file and a file that changed: all kept, and a second and third drop add nothing', async () => {
  const { page, who } = await open()
  const tree: Tree = {
    'Odd/🏖️ beach.txt': Buffer.from('emoji'),
    'Odd/.env': Buffer.from('dot'),
    'Odd/.hidden/inside.txt': Buffer.from('inside'),
    'Odd/Cafe\u0301 menu.txt': Buffer.from('decomposed'),
    'Odd/a.txt': Buffer.from('first'),
    'Odd/a(1).txt': Buffer.from('second one'),
    'Odd/empty.dat': Buffer.alloc(0),
    'Odd/100% #1 ? &.txt': Buffer.from('signs'),
  }
  const onBox = Object.fromEntries(Object.entries(hashes(tree)).map(([path, digest]) => [path.normalize('NFC'), digest]))
  const stored = async () => Object.fromEntries(Object.entries(await box(who)).map(([path, digest]) => [path.normalize('NFC'), digest]))
  await drop(page, tree)
  await titled(page, t('upload.title.done'))
  expect(await stored()).toEqual(onBox)
  await drop(page, tree)
  await titled(page, t('upload.title.there'))
  expect(await stored()).toEqual(onBox)
  // Changed between runs, another size: stored beside the old one, once.
  const changed = { ...tree, 'Odd/.env': Buffer.from('dot, edited later') }
  const both = { ...onBox, 'Odd/.env(1)': hash(changed['Odd/.env']) }
  await drop(page, changed)
  await titled(page, t('upload.title.done'))
  expect(await stored()).toEqual(both)
  await drop(page, changed)
  await titled(page, t('upload.title.there'))
  expect(await stored()).toEqual(both)
}, 90_000)

test('two tabs upload the same folder one after the other has made it: nothing is lost', async () => {
  const { page, who, context } = await open()
  const tree = work(10)
  const second = await show(context, '/files')
  await slowUploads(page, 400)
  await slowUploads(second, 400)
  await drop(page, tree)
  await page.locator('section.up').getByText(/of 10 files/).waitFor()
  await drop(second, tree)
  await titled(page, t('upload.title.done'))
  await titled(second, t('upload.title.done'))
  const stored = await box(who)
  // Every file is there at least once with the right bytes; extra copies are numbered, never a second folder.
  for (const [path, digest] of Object.entries(hashes(tree))) expect(stored[path]).toBe(digest)
  expect([...new Set((await items(who)).filter(([path]) => path.endsWith('/')).map(([path]) => path))].sort()).toEqual(['Work/', 'Work/even/', 'Work/odd/'])
}, 90_000)

test('signing out during an upload stops it', async () => {
  const { page, who } = await open()
  const tree = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`loose${i}.txt`, Buffer.from(`file ${i}`)]))
  await slowUploads(page, 1500)
  await drop(page, tree)
  await page.locator('section.up .up-row').first().waitFor()
  await signOut(page)
  const then = Object.keys(await box(who)).length
  await Bun.sleep(4000)
  expect(Object.keys(await box(who)).length).toBe(then)
  expect(then).toBeLessThan(8)
  expect(await page.locator('section.up').count()).toBe(0)
}, 90_000)

// B-018: fails until fixed. The first tab does not notice that the browser's cookie is now another account's.
test('another account signs in from a second tab during an upload: none of the files reach that account (B-018)', async () => {
  const { page, context } = await open()
  const other = await register(server.url, `real${++users}`, USER_PASSWORD)
  const tree = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`private${i}.txt`, Buffer.from(`of the first account ${i}`)]))
  const second = await show(context, '/files')
  await slowUploads(page, 6000)
  await drop(page, tree)
  await page.locator('section.up .up-row').first().waitFor()
  await signOut(second)
  await second.locator('#identifier').fill(other.email)
  await second.locator('input[type=password]').fill(USER_PASSWORD)
  await second.getByRole('button', { name: t('auth.sign_in'), exact: true }).click()
  await second.locator('.fpage h1').waitFor()
  await Bun.sleep(22_000)
  expect(Object.keys(await box(other))).toEqual([])
}, 90_000)

// B-019: fails until fixed.
test('a.txt and a(1).txt beside an older a.txt: a stop before the second never counts it as there (B-019)', async () => {
  const { page, who, context } = await open()
  const older: Tree = { 'Docs/a.txt': Buffer.from('old') }
  const tree: Tree = { 'Docs/a.txt': Buffer.from('new a!'), 'Docs/a(1).txt': Buffer.from('other!') }
  await drop(page, older)
  await titled(page, t('upload.title.done'))
  // The first run ends after `a.txt`: the tab closes while `a(1).txt` is still waiting to be sent.
  await page.evaluate(() => {
    const send = XMLHttpRequest.prototype.send
    XMLHttpRequest.prototype.send = function (body) {
      if (body instanceof FormData && body.get('name') === 'a(1).txt') return
      return send.call(this, body)
    }
  })
  await drop(page, tree)
  await page.locator('section.up').getByText(/1 of 2 files/).waitFor()
  await page.close()
  const again = await show(context, '/files')
  await drop(again, tree)
  await titled(again, t('upload.title.done'))
  expect(Object.values(await box(who))).toContain(hash(tree['Docs/a(1).txt']))
}, 90_000)

test('two tabs drop the same new folder at the same moment: every file is there with its bytes', async () => {
  const { page, who, context } = await open()
  const tree = work(10)
  const second = await show(context, '/files')
  await Promise.all([drop(page, tree), drop(second, tree)])
  await titled(page, t('upload.title.done')).catch(() => titled(page, t('upload.title.there')))
  await titled(second, t('upload.title.done')).catch(() => titled(second, t('upload.title.there')))
  const digests = Object.values(await box(who))
  for (const digest of Object.values(hashes(tree))) expect(digests).toContain(digest)
}, 90_000)

describe('R-121', () => {
  const json = (title: string, at: string, more: Record<string, unknown> = {}) => Buffer.from(JSON.stringify({ title, photoTakenTime: { timestamp: String(Date.parse(at) / 1000) }, geoData: { latitude: 0, longitude: 0 }, ...more }))
  const albumData = (title: string) => Buffer.from(JSON.stringify({ title }))

  /** Two parts in two roots, one photo in three albums, another whose data lies in the other part. */
  function parts(): Tree {
    const year = 'Google Photos/Photos from 2019'
    const tree: Tree = {
      [`Takeout/${year}/shared.jpg`]: jpegs[0],
      [`Takeout/${year}/shared.jpg.json`]: json('shared.jpg', '2019-12-31T12:30:00Z', { favorited: true }),
      [`Takeout/${year}/split.jpg`]: jpegs[1],
      [`Takeout 2/${year}/split.jpg.json`]: json('split.jpg', '2019-06-15T00:00:00Z'),
      [`Takeout 2/${year}/second.jpg`]: jpegs[2],
      [`Takeout 2/${year}/second.jpg.json`]: json('second.jpg', '2019-03-10T12:00:00Z'),
    }
    for (const [index, name] of ['One', 'Two', 'Three'].entries()) {
      const root = index === 2 ? 'Takeout 2' : 'Takeout'
      tree[`${root}/Google Photos/${name}/metadata.json`] = albumData(name)
      tree[`${root}/Google Photos/${name}/shared.jpg`] = jpegs[0]
      tree[`${root}/Google Photos/${name}/shared.jpg.json`] = tree[`Takeout/${year}/shared.jpg.json`]
    }
    return tree
  }

  const get = async <T>(who: Account, path: string) => ((await (await api(server.url, path, { token: who.token })).json()) as { data: T }).data
  interface Photo {
    name: string
    taken_at: string
    favorite: boolean
  }
  const photos = async (who: Account, query = '') => (await get<{ items: Photo[] }>(who, `/photos?limit=500${query}`)).items
  async function albums(who: Account): Promise<Record<string, string[]>> {
    const out: Record<string, string[]> = {}
    for (const album of await get<{ id: string; name: string }[]>(who, '/photos/albums')) out[album.name in out ? `${album.name} #2` : album.name] = (await photos(who, `&album=${album.id}`)).map((p) => p.name).sort()
    return out
  }
  const monthly = (who: Account, on: boolean) => api(server.url, '/me/photos-settings', { method: 'PATCH', token: who.token, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ organize_by_month: on }) })

  async function runImport(page: Page, tree: Tree): Promise<void> {
    await drop(page, tree)
    const sheet = page.getByRole('dialog', { name: t('gp.title') })
    await sheet.locator('button.primary:enabled').click()
    await titled(page, t('gp.done'))
  }

  const all = ['shared.jpg', 'split.jpg', 'second.jpg']
  const wanted = (folder: (month: string) => string) =>
    Object.fromEntries([
      [`${folder('2020/01')}shared.jpg`, hash(jpegs[0])],
      [`${folder('2019/06')}split.jpg`, hash(jpegs[1])],
      [`${folder('2019/03')}second.jpg`, hash(jpegs[2])],
    ])
  const inAlbums = { One: ['shared.jpg'], Two: ['shared.jpg'], Three: ['shared.jpg'] }

  test('two roots and three albums, far from UTC; again with the month setting changed; again after a photo went to the Trash', async () => {
    const { page, who } = await open('/photos', 'Pacific/Auckland')
    await monthly(who, true)
    await runImport(page, parts())
    expect(await box(who)).toEqual(wanted((month) => `Photos/${month}/`))
    expect(await albums(who)).toEqual(inAlbums)
    expect((await photos(who, '&favorite=true')).map((p) => p.name)).toEqual(['shared.jpg'])
    // Auckland is 13 hours ahead in December and 12 in June: the clock of this computer, not of the box.
    expect(Object.fromEntries((await photos(who)).map((p) => [p.name, p.taken_at]))).toEqual({ 'shared.jpg': '2020-01-01T01:30:00Z', 'split.jpg': '2019-06-15T12:00:00Z', 'second.jpg': '2019-03-11T01:00:00Z' })

    await monthly(who, false)
    await page.reload()
    await page.locator('.fpage h1').waitFor()
    await runImport(page, parts())
    expect(await box(who)).toEqual(wanted((month) => `Photos/${month}/`))
    expect(await albums(who)).toEqual(inAlbums)

    const [, id] = (await items(who)).find(([path]) => path.endsWith('shared.jpg'))!
    expect((await api(server.url, `/files/${id}`, { method: 'DELETE', token: who.token })).status).toBe(200)
    await page.reload()
    await page.locator('.fpage h1').waitFor()
    await runImport(page, parts())
    const after = await box(who)
    expect(Object.keys(after).map((path) => path.split('/').pop()).sort()).toEqual([...all].sort())
    expect(after['Photos/shared.jpg']).toBe(hash(jpegs[0]))
    expect(await albums(who)).toEqual(inAlbums)
    expect((await photos(who, '&favorite=true')).map((p) => p.name)).toEqual(['shared.jpg'])
    expect((await get<{ items: unknown[] }>(who, '/trash')).items.length).toBe(1)
  }, 120_000)
})

test('two browsers on an empty box register at the same moment: one account is in, the other waits, both kept', async () => {
  // No admin password, so that the harness leaves the box as it comes.
  const empty = await startServer({ ADMIN_PASSWORD: '' })
  try {
    const pages: Page[] = []
    for (const name of ['mei', 'jun']) {
      const context = await browser.newContext({ locale: 'en-US' })
      contexts.push(context)
      context.setDefaultTimeout(20_000)
      const page = await context.newPage()
      await page.goto(empty.url + '/')
      await page.locator('h1', { hasText: t('auth.first.title') }).waitFor()
      await page.getByRole('textbox', { name: t('auth.display_name') }).fill(name)
      await page.getByRole('textbox', { name: t('auth.email') }).fill(`${name}@example.test`)
      await page.locator('input[type=password]').fill(USER_PASSWORD)
      pages.push(page)
    }
    await Promise.all(pages.map((page) => page.getByRole('button', { name: t('auth.register'), exact: true }).click()))
    await Bun.sleep(4000)
    const where = pages.map((page) => new URL(page.url()).pathname).sort()
    expect(where.filter((path) => path === '/files').length).toBe(1)
    const health = await (await fetch(empty.url + '/api/v1/health')).json()
    expect((health as { needs_first_account: boolean }).needs_first_account).toBe(false)
  } finally {
    empty.stop()
  }
}, 90_000)

// B-020: fails until fixed.
test('an upload cut off by a power loss leaves neither an item nor its half-written file (B-020)', async () => {
  const { who } = await open()
  const socket = connect(Number(new URL(server.url).port), '127.0.0.1').on('error', () => {})
  socket.write(`POST /api/v1/files/upload HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer ${who.token}\r\nContent-Type: multipart/form-data; boundary=x\r\nContent-Length: 8000000\r\n\r\n`)
  socket.write('--x\r\nContent-Disposition: form-data; name="file"; filename="cut.bin"\r\nContent-Type: application/octet-stream\r\n\r\n')
  socket.write(Buffer.alloc(3_000_000, 7))
  await Bun.sleep(1000)
  const half = () => onDrive(join(server.dir, 'drive')).filter((size) => size > 500_000).length
  expect(half()).toBe(1)
  await server.kill()
  socket.destroy()
  await server.start()
  expect(Object.keys(await box(who))).toEqual([])
  expect(half()).toBe(0)
}, 90_000)
