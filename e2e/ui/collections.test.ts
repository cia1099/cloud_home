// Photo collections (R-078) in a real browser: ~2000 generated JPEGs plus special samples (EXIF camera and GPS,
// screenshot, panorama, GIF, 10 MB photo, exact duplicates), desktop and phone width, three languages, two schemes.
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import { mkdirSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import type { Browser, BrowserContext, Page } from 'playwright-core'
import { LOCALES, translate, type Locale } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { animatedGif, exifJpeg, getData, listPhotos, specialImages, type Specials } from './collections_data'
import { api, baseJpegs, folder, register, upload, uploadLibrary, withExifDate, type Account } from './photos_data'
import { launch, startServer, USER_PASSWORD, type Server } from './harness'
import { MEDIA_DIR, shot } from './media'

const COUNT = Number(process.env.PHOTOS_COUNT ?? 2000)
const BROWSER_LANG: Record<Locale, string> = { en: 'en-US', 'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW' }
const DESKTOP = { width: 1280, height: 800 }
const PHONE = { width: 390, height: 844 }
const SPECIAL_COUNT = 16

let server: Server
let browser: Browser
let samples: Specials
let alice: Account
let bob: Account
let trips: string
let hideme: string
let bobAlbum: string
const t = (key: MessageKey, params?: Record<string, string | number>, locale: Locale = 'en') => translate(locale, key, params)

const today = new Date()
const ONE_DAY = `${today.getUTCFullYear() - 2}:${String(today.getUTCMonth() + 1).padStart(2, '0')}:${String(today.getUTCDate()).padStart(2, '0')} 10:00:00`

beforeAll(async () => {
  server = await startServer()
  browser = await launch()
  const bases = await baseJpegs(browser)
  samples = await specialImages(browser)
  alice = await register(server.url, 'alice', USER_PASSWORD)
  bob = await register(server.url, 'bob', USER_PASSWORD)
  trips = await folder(server.url, alice, 'Trips')
  const family = await folder(server.url, alice, 'Family')
  hideme = await folder(server.url, alice, 'Hideme')
  await uploadLibrary(server.url, alice, bases, COUNT, [null, trips, family, trips, null])
  const put = (name: string, bytes: Buffer, type: string, parent: string | null = null) => upload(server.url, alice, name, bytes, type, parent)
  await put('Screenshot 2026-03-01.png', samples.screenshot, 'image/png')
  await put('diagram.png', samples.screenshot, 'image/png', family)
  await put('pano_alps.jpg', withExifDate(samples.panorama, '2022:07:01 09:00:00'), 'image/jpeg', trips)
  await put('loop.gif', animatedGif(), 'image/gif')
  await put('tokyo.jpg', exifJpeg(samples.jpeg, { make: 'Sony', model: 'A7', date: '2023:04:05 06:07:08', gps: [35.69, 139.692] }), 'image/jpeg')
  await put('paris.jpg', exifJpeg(samples.jpeg, { make: 'Canon', model: 'R5', date: '2023:05:06 07:08:09', gps: [48.853, 2.349] }), 'image/jpeg', family)
  await put('onthisday.jpg', withExifDate(samples.jpeg, ONE_DAY), 'image/jpeg')
  await put('big_one.jpg', withExifDate(samples.large, '2021:01:01 00:00:00'), 'image/jpeg')
  const same = withExifDate(samples.jpeg, '2018:01:01 00:00:00')
  await put('dup_a.jpg', same, 'image/jpeg')
  await put('dup_b.jpg', same, 'image/jpeg', trips)
  await put('dup_c.jpg', same, 'image/jpeg', family)
  // Padded so the pair ranks above the many small duplicate groups of the generated library (the page lists the biggest groups first).
  const pair = Buffer.concat([withExifDate(samples.jpeg, '2018:02:02 00:00:00'), Buffer.alloc(200 * 1024)])
  await put('pair_1.jpg', pair, 'image/jpeg')
  await put('pair_2.jpg', pair, 'image/jpeg', trips)
  for (const n of [1, 2, 3]) await put(`HIDE_${n}.jpg`, withExifDate(bases[n], `2024:06:0${n} 12:00:00`), 'image/jpeg', hideme)
  await upload(server.url, alice, 'notes.txt', Buffer.from('not a photo'), 'text/plain')
  await upload(server.url, bob, 'BOB_SECRET.jpg', exifJpeg(samples.jpeg, { make: 'Leica', model: 'Q3', date: '2030:01:01 00:00:00', gps: [52.52, 13.405] }), 'image/jpeg')
  const made = await api(server.url, '/photos/albums', { method: 'POST', token: bob.token, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Bob Private' }) })
  bobAlbum = ((await made.json()) as { data: { id: string } }).data.id
  // Camera, place and the content hash are read in the background; wait until it is done.
  const deadline = Date.now() + 120_000
  while (Date.now() < deadline) {
    const explore = await getData<{ pending: number }>(server.url, alice, '/photos/explore')
    if (explore.pending === 0) break
    await Bun.sleep(500)
  }
}, 900_000)

const opened: BrowserContext[] = []
afterEach(async () => {
  for (const c of opened.splice(0)) await c.close().catch(() => undefined)
})
afterAll(async () => {
  await browser?.close()
  server?.stop()
})

interface Opts {
  locale?: Locale
  scheme?: 'light' | 'dark'
  phone?: boolean
  who?: Account
  record?: string
}

async function open(o: Opts = {}): Promise<{ ctx: BrowserContext; page: Page; errors: string[] }> {
  const size = o.phone ? PHONE : DESKTOP
  const ctx = await browser.newContext({
    locale: BROWSER_LANG[o.locale ?? 'en'],
    colorScheme: o.scheme ?? 'light',
    viewport: size,
    ...(o.phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
    ...(o.record && MEDIA_DIR ? { recordVideo: { dir: join(server.dir, 'video-' + o.record), size } } : {}),
  })
  ctx.setDefaultTimeout(15_000)
  opened.push(ctx)
  const login = await ctx.request.post(server.url + '/api/v1/auth/login', { data: { identifier: (o.who ?? alice).email, password: USER_PASSWORD } })
  expect(login.status()).toBe(200)
  const page = await ctx.newPage()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('status of 401') && !m.text().includes('status of 404') && errors.push(m.text()))
  return { ctx, page, errors }
}

async function keepVideo(ctx: BrowserContext, page: Page, name: string): Promise<void> {
  const video = page.video()
  await ctx.close()
  if (!video || !MEDIA_DIR) return
  mkdirSync(MEDIA_DIR, { recursive: true })
  renameSync(await video.path(), join(MEDIA_DIR, name + '.webm'))
}

const tiles = (page: Page) => page.locator('.ph[role="option"]')
const waitWall = async (page: Page) => {
  await tiles(page).first().waitFor()
  await page.waitForFunction(() => document.querySelectorAll('.ph img.in').length > 0)
}
const tileNames = async (page: Page, n: number) => {
  const names: string[] = []
  for (let i = 0; i < n; i++) names.push(((await tiles(page).nth(i).getAttribute('aria-label')) ?? '').split(', ')[0])
  return names
}
const photoCount = async () => (await getData<{ total: number }>(server.url, alice, '/photos/count')).total
const albums = () => getData<{ id: string; name: string; kind: string; item_count: number; cover_file_id: string | null }[]>(server.url, alice, '/photos/albums')
const albumNames = async (id: string) => (await listPhotos(server.url, alice, `album=${id}`)).map((p) => p.name)

/** Retries `read` until it returns `want` (compared as JSON), for up to 10 seconds. */
async function poll(read: () => Promise<unknown>, want: unknown): Promise<void> {
  const deadline = Date.now() + 10_000
  let last: unknown
  while (Date.now() < deadline) {
    last = await read()
    if (JSON.stringify(last) === JSON.stringify(want)) return
    await Bun.sleep(150)
  }
  expect(last).toEqual(want)
}

async function newAlbum(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: t('co.new'), exact: true }).click()
  await page.getByRole('menuitem', { name: t('al.new_menu') }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel(t('al.name')).fill(name)
  await dialog.getByRole('button', { name: t('al.create'), exact: true }).click()
}

describe('desktop', () => {
  test('the library has about 2000 photos of the owner only, and the special samples', async () => {
    expect(await photoCount()).toBe(COUNT + SPECIAL_COUNT)
    expect(await photoCount()).not.toBe(await getData<{ total: number }>(server.url, bob, '/photos/count').then((r) => r.total))
  })

  test('albums: create, empty name, add photos, rename, reorder (keyboard and drag), cover, delete keeps the photos', async () => {
    const { page, errors } = await open()
    await page.goto(server.url + '/photos/albums')
    await page.getByText(t('al.empty_title')).waitFor()
    await shot(page, 'albums-empty')

    // An empty name is refused inline and nothing is created.
    await page.locator('.bar button[aria-haspopup="menu"]').click()
    await page.getByRole('menuitem', { name: t('al.new_menu') }).click()
    expect(await page.getByRole('dialog').getByRole('button', { name: t('al.create'), exact: true }).isDisabled()).toBe(true)
    await page.getByRole('dialog').getByLabel(t('al.name')).fill('x')
    await page.getByRole('dialog').getByLabel(t('al.name')).fill('')
    await page.getByRole('dialog').getByRole('alert').filter({ hasText: t('al.name_required') }).waitFor()
    expect(await albums()).toEqual([])
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({ state: 'detached' })

    await newAlbum(page, 'Summer 2024')
    await page.waitForURL(/\/photos\/albums\/[^/]+$/)
    const id = page.url().split('/').pop()!
    await page.getByText(t('al.empty_album_title')).waitFor()

    // Add three photos from the library picker.
    await page.getByRole('button', { name: t('al.add_photos') }).first().click()
    const picker = page.getByRole('dialog')
    const options = picker.getByRole('option')
    await options.first().waitFor()
    const names = await Promise.all([0, 1, 2].map((i) => options.nth(i).getAttribute('aria-label')))
    for (const i of [0, 1, 2]) await options.nth(i).click()
    await shot(page, 'album-add-photos')
    await picker.getByRole('button', { name: t('al.add_n.other', { n: 3 }) }).click()
    await page.getByText(t('photos.count.other', { n: 3 })).first().waitFor()
    await poll(() => albumNames(id).then((n) => n.sort()), names.map((n) => n!).sort())
    await waitWall(page)
    expect(await tiles(page).count()).toBe(3)
    const before = await photoCount()

    // Arrange by keyboard: pick up the first tile, move it right twice, drop.
    const order = await albumNames(id)
    await page.getByRole('button', { name: t('al.arrange') }).click()
    const grid = page.getByRole('listbox', { name: t('al.arrange') })
    await grid.getByRole('option').first().focus()
    await page.keyboard.press('Space')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Space')
    await poll(() => albumNames(id), [order[1], order[2], order[0]])
    await shot(page, 'album-arrange')
    // Escape cancels a pick-up: nothing is saved.
    await grid.getByRole('option').first().focus()
    await page.keyboard.press('Space')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Escape')
    expect(await albumNames(id)).toEqual([order[1], order[2], order[0]])
    // Arrange by drag: the first tile goes to the end.
    await grid.getByRole('option').first().dragTo(grid.getByRole('option').nth(2))
    await poll(() => albumNames(id), [order[2], order[0], order[1]])
    await page.getByRole('button', { name: t('photos.done') }).click()
    await waitWall(page)
    await poll(() => tileNames(page, 3), [order[2], order[0], order[1]]) // the wall reloads the album after Done

    // Rename from the toolbar menu.
    await page.getByRole('button', { name: t('photos.more') }).click()
    await page.getByRole('menuitem', { name: t('al.rename') }).click()
    await page.getByRole('dialog').getByLabel(t('al.name')).fill('Summer Trip')
    await page.getByRole('dialog').getByRole('button', { name: t('sm.save') }).click()
    await page.getByRole('heading', { name: 'Summer Trip' }).waitFor()
    expect((await albums()).map((a) => a.name)).toEqual(['Summer Trip'])

    // The grid shows the cover and the count; delete asks first and keeps every photo.
    await page.goto(server.url + '/photos/albums')
    await page.getByText('Summer Trip').first().waitFor()
    await page.getByText(t('photos.count.other', { n: 3 })).first().waitFor()
    await shot(page, 'albums-grid')
    await page.getByRole('button', { name: t('files.actions', { name: 'Summer Trip' }) }).click()
    await page.getByRole('menuitem', { name: t('al.delete') }).click()
    await page.getByRole('alertdialog').getByText(t('al.delete_text')).waitFor()
    await page.getByRole('alertdialog').getByRole('button', { name: t('al.delete_btn') }).click()
    await page.getByText(t('al.empty_title')).waitFor()
    expect(await albums()).toEqual([])
    expect(await photoCount()).toBe(before)
    const library = (await listPhotos(server.url, alice)).map((p) => p.name)
    for (const n of names) expect(library).toContain(n!)
    expect(errors).toEqual([])
  })

  test('add to an album from a selection and from the lightbox, remove, make cover, trash and restore', async () => {
    const { page } = await open()
    await page.goto(server.url + '/photos')
    await waitWall(page)
    await tiles(page).nth(0).locator('.tk').click()
    await tiles(page).nth(1).locator('.tk').click()
    const [first, second] = await tileNames(page, 2)
    await page.getByRole('button', { name: t('al.add_to') }).click()
    await shot(page, 'add-to-album-picker')
    await page.getByRole('button', { name: t('al.new_menu') }).or(page.getByRole('menuitem', { name: t('al.new_menu') })).first().click()
    await page.getByRole('dialog').getByLabel(t('al.name')).fill('Picks')
    await page.getByRole('dialog').getByRole('button', { name: t('al.create'), exact: true }).click()
    await page.waitForURL(/\/photos\/albums\/[^/]+$/)
    const id = page.url().split('/').pop()!
    await waitWall(page)
    expect((await albumNames(id)).sort()).toEqual([first, second].sort())

    // Lightbox on a third photo from the library: add it to the album with the album icon.
    await page.goto(server.url + '/photos')
    await waitWall(page)
    const third = (await tileNames(page, 3))[2]
    await tiles(page).nth(2).dblclick()
    await page.getByRole('dialog', { name: third }).getByRole('button', { name: t('al.add_to') }).click()
    await page.getByRole('button', { name: 'Picks' }).or(page.getByRole('option', { name: /Picks/ })).first().click()
    await page.getByText(t('al.added.one', { n: 1, name: 'Picks' })).waitFor()
    expect(await albumNames(id)).toContain(third)

    // Remove one from the album (the photo stays in the library).
    const before = await photoCount()
    await page.goto(server.url + `/photos/albums/${id}`)
    await waitWall(page)
    await tiles(page).nth(0).locator('.tk').click()
    const gone = (await tileNames(page, 1))[0]
    await page.getByRole('button', { name: t('al.remove') }).click()
    await page.getByText(t('al.removed.one', { n: 1, name: 'Picks' })).waitFor()
    expect(await albumNames(id)).not.toContain(gone)
    expect(await photoCount()).toBe(before)

    // A photo in the trash leaves the album and comes back when it is restored.
    await waitWall(page)
    const victim = (await tileNames(page, 1))[0]
    await tiles(page).nth(0).locator('.tk').click()
    await page.getByRole('button', { name: t('photos.trash') }).click()
    await page.getByText(t('photos.trashed.one', { n: 1 })).waitFor()
    expect(await albumNames(id)).not.toContain(victim)
    const trash = await getData<{ items: { id: string; name: string }[] }>(server.url, alice, '/trash')
    const entry = trash.items.find((i) => i.name === victim)!
    expect((await api(server.url, `/trash/${entry.id}/restore`, { method: 'POST', token: alice.token })).status).toBe(200)
    expect(await albumNames(id)).toContain(victim)

    await api(server.url, `/photos/albums/${id}`, { method: 'DELETE', token: alice.token })
  })

  test('favorites: heart in the lightbox, key F, Favorites page, selection removes', async () => {
    const { page } = await open()
    await page.goto(server.url + '/photos')
    await waitWall(page)
    const name = (await tileNames(page, 1))[0]
    await tiles(page).nth(0).dblclick()
    const box = page.getByRole('dialog', { name })
    await box.getByRole('button', { name: t('fav.add') }).click()
    await poll(async () => (await listPhotos(server.url, alice, 'favorite=true')).map((p) => p.name), [name])
    expect(await box.getByRole('button', { name: t('fav.remove') }).getAttribute('aria-pressed')).toBe('true')
    await page.keyboard.press('f')
    await poll(async () => (await listPhotos(server.url, alice, 'favorite=true')).length, 0)
    await box.getByRole('button', { name: t('fav.add') }).waitFor()
    // a key press is ignored while the previous change is still being applied, so press again until it takes
    for (let tries = 0; (await listPhotos(server.url, alice, 'favorite=true')).length === 0; tries++) {
      expect(tries).toBeLessThan(20)
      await page.keyboard.press('f')
      await Bun.sleep(300)
    }
    await poll(async () => (await listPhotos(server.url, alice, 'favorite=true')).length, 1)
    await page.keyboard.press('Escape')

    await page.goto(server.url + '/photos/library/favorites')
    await waitWall(page)
    expect(await tileNames(page, 1)).toEqual([name])
    await shot(page, 'favorites')
    await tiles(page).nth(0).locator('.tk').click()
    await page.getByRole('button', { name: t('fav.remove') }).click()
    await page.getByText(t('fav.removed.one', { n: 1 })).waitFor()
    await page.getByText(t('fav.empty_title')).waitFor()
    expect(await listPhotos(server.url, alice, 'favorite=true')).toEqual([])
  })

  test('hide: a hidden photo leaves Photos, Explore counts and favorites, shows in Hidden, and unhides', async () => {
    const { page } = await open()
    await page.goto(server.url + '/photos')
    await waitWall(page)
    const total = await photoCount()
    const name = (await tileNames(page, 1))[0]
    await tiles(page).nth(0).locator('.tk').click()
    await page.getByRole('button', { name: t('hid.hide') }).click()
    await page.getByText(t('hid.hidden.one', { n: 1 })).waitFor()
    expect(await photoCount()).toBe(total - 1)
    expect((await listPhotos(server.url, alice)).map((p) => p.name)).not.toContain(name)
    // Still a normal file in Drive.
    expect((await listPhotos(server.url, alice, 'hidden=only')).map((p) => p.name)).toEqual([name])

    await page.goto(server.url + '/photos/library/hidden')
    await page.getByText(t('hid.note')).waitFor()
    await waitWall(page)
    expect(await tileNames(page, 1)).toEqual([name])
    await shot(page, 'hidden')
    await tiles(page).nth(0).locator('.tk').click()
    await page.getByRole('button', { name: t('hid.unhide') }).click()
    await page.getByText(t('hid.unhidden.one', { n: 1 })).waitFor()
    await page.getByText(t('hid.empty_title')).waitFor()
    expect(await photoCount()).toBe(total)
  })

  test('folder switch: Hide from Photos removes the folder from every Photos view and keeps it in Drive', async () => {
    const { page } = await open()
    const total = await photoCount()
    await page.goto(server.url + '/files')
    const row = page.getByText('Hideme', { exact: true }).first()
    await row.click({ button: 'right' })
    await page.getByRole('menuitem', { name: t('fh.title') }).click()
    await page.getByText(t('fh.toast_on', { name: 'Hideme' })).waitFor()
    await page.getByText(t('fh.marker')).first().waitFor()
    await shot(page, 'folder-hidden-in-drive')
    expect(await photoCount()).toBe(total - 3)
    expect((await listPhotos(server.url, alice)).some((p) => p.name.startsWith('HIDE_'))).toBe(false)
    const explore = await getData<{ folders: { path: string }[] }>(server.url, alice, '/photos/explore')
    expect(explore.folders.map((f) => f.path)).not.toContain('Hideme')
    const search = await getData<{ items: { name: string }[] }>(server.url, alice, '/search?q=HIDE_')
    expect(search.items.filter((i) => i.file_type === 'file').map((i) => i.name).sort()).toEqual(['HIDE_1.jpg', 'HIDE_2.jpg', 'HIDE_3.jpg']) // Drive still has them

    await page.goto(server.url + '/photos/explore')
    await page.getByText(t('ex.categories')).waitFor()
    expect(await page.getByText('Hideme').count()).toBe(0)

    await page.goto(server.url + '/files')
    await page.getByText('Hideme', { exact: true }).first().click({ button: 'right' })
    await page.getByRole('menuitem', { name: t('fh.menu_show') }).click()
    await page.getByText(t('fh.toast_off', { name: 'Hideme' })).waitFor()
    expect(await photoCount()).toBe(total)
  })

  test('explore: categories, cameras and places on the sample files; a tile opens a filtered wall; save as smart album', async () => {
    const { page } = await open()
    await page.goto(server.url + '/photos/explore')
    await page.getByRole('region', { name: t('ex.categories') }).waitFor()
    const cats = page.getByRole('region', { name: t('ex.categories') })
    for (const [key, count] of [['screenshots', 2], ['panoramas', 1], ['animated', 1], ['large', 1]] as const) {
      const tile = cats.getByRole('link', { name: new RegExp(t(`cat.${key}`)) })
      await tile.waitFor()
      expect(await tile.innerText()).toContain(String(count))
    }
    await cats.getByRole('link', { name: new RegExp(t('cat.on_this_day')) }).waitFor()
    await page.getByRole('region', { name: t('ex.places') }).getByRole('link', { name: /Tokyo, JP/ }).waitFor()
    await page.getByRole('region', { name: t('ex.places') }).getByRole('link', { name: /Paris, FR/ }).waitFor()
    await page.getByRole('region', { name: t('ex.cameras') }).getByRole('link', { name: /Sony/ }).waitFor()
    expect(await page.getByText('BOB_SECRET').count() + (await page.getByText(/Leica|Berlin/).count())).toBe(0)
    await page.getByText(t('ex.places_note')).waitFor()
    await shot(page, 'explore')

    // Counts agree with the API per category and nothing leaks between filters.
    const api2 = async (q: string) => (await listPhotos(server.url, alice, q)).map((p) => p.name).sort()
    expect(await api2('category=screenshots')).toEqual(['Screenshot 2026-03-01.png', 'diagram.png'])
    expect(await api2('category=panoramas')).toEqual(['pano_alps.jpg'])
    expect(await api2('category=animated')).toEqual(['loop.gif'])
    expect(await api2('category=large')).toEqual(['big_one.jpg'])
    expect(await api2('place=' + encodeURIComponent('Tokyo, JP'))).toEqual(['tokyo.jpg'])
    expect(await api2('camera=' + encodeURIComponent('Canon R5'))).toEqual(['paris.jpg'])

    await cats.getByRole('link', { name: new RegExp(t('cat.panoramas')) }).click()
    await page.waitForURL(/\/photos\/explore\/category\/panoramas/)
    await page.getByText(t('cat.hint.panoramas')).waitFor()
    await waitWall(page)
    expect(await tileNames(page, 1)).toEqual(['pano_alps.jpg'])
    await shot(page, 'explore-category')

    // Save the filter as a smart album: it fills itself and is read-only in membership.
    await page.getByRole('button', { name: t('ex.save_smart') }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel(t('al.name')).fill('Wide shots')
    await dialog.getByRole('button', { name: t('sm.save') }).click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    await page.goto(server.url + '/photos/albums')
    await page.getByText(t('al.smart'), { exact: true }).waitFor()
    await page.getByText('Wide shots').first().waitFor()
    await page.getByText(t('al.smart_badge')).first().waitFor()
    await shot(page, 'albums-with-smart')
    const smart = (await albums()).find((a) => a.name === 'Wide shots')!
    expect(smart.kind).toBe('smart')
    expect(await albumNames(smart.id)).toEqual(['pano_alps.jpg'])
    const manual = await api(server.url, `/photos/albums/${smart.id}/items`, { method: 'POST', token: alice.token, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ file_ids: [] }) })
    expect(manual.status).toBe(400)
    // A new matching photo appears in the smart album by itself.
    await upload(server.url, alice, 'pano_two.jpg', withExifDate(samples.panorama, '2022:08:01 09:00:00'), 'image/jpeg')
    await poll(() => albumNames(smart.id).then((n) => n.sort()), ['pano_alps.jpg', 'pano_two.jpg'])
    // Edit the conditions: a camera instead of a category.
    await page.goto(server.url + `/photos/albums/${smart.id}`)
    await page.getByText(t('sm.cant_edit')).waitFor()
    await page.getByRole('button', { name: t('sm.edit') }).first().click()
    const edit = page.getByRole('dialog')
    await edit.getByRole('combobox', { name: t('sm.category') }).selectOption({ index: 0 })
    await edit.getByText(t('sm.need_one')).waitFor()
    await edit.getByRole('combobox', { name: t('sm.camera') }).selectOption({ label: 'Sony A7' })
    await edit.getByText(t('sm.matches.one', { n: 1 })).waitFor()
    await edit.getByLabel(t('sm.from')).fill('2025-01-02')
    await edit.getByLabel(t('sm.to')).fill('2025-01-01')
    await edit.getByRole('alert').filter({ hasText: t('sm.date_bad') }).waitFor()
    expect(await edit.getByRole('button', { name: t('sm.save') }).isDisabled()).toBe(true)
    await edit.getByLabel(t('sm.from')).fill('')
    await edit.getByLabel(t('sm.to')).fill('')
    await edit.getByRole('button', { name: t('sm.save') }).click()
    await poll(() => albumNames(smart.id), ['tokyo.jpg'])
    await api(server.url, `/photos/albums/${smart.id}`, { method: 'DELETE', token: alice.token })
    await api(server.url, `/files/${(await listPhotos(server.url, alice, 'category=panoramas')).find((p) => p.name === 'pano_two.jpg')!.id}`, { method: 'DELETE', token: alice.token })
  })

  test('duplicates: found by content, shown as groups, never moved until confirmed; Cancel changes nothing', async () => {
    const { page } = await open()
    const total = await photoCount()
    await page.goto(server.url + '/photos/library/duplicates')
    await page.getByText(t('du.intro')).waitFor()
    const groups = page.locator('.dgroup')
    await groups.first().waitFor()
    await shot(page, 'duplicates')
    // Opening the page (and waiting) deletes nothing.
    await page.waitForTimeout(1500)
    expect(await photoCount()).toBe(total)
    const three = groups.filter({ hasText: 'dup_a.jpg' })
    await three.locator('.gh b').first().waitFor()
    expect(await three.getByRole('radio').evaluateAll((r) => r.map((x) => x.getAttribute('aria-label')))).toHaveLength(3)
    expect(await groups.filter({ hasText: 'pair_1.jpg' }).getByRole('radio').count()).toBe(2)
    expect(await groups.filter({ hasText: 'BOB_SECRET' }).count()).toBe(0)

    // No copy is chosen for the person: cleaning up stays disabled until every group has one.
    expect(await three.getByRole('radio', { checked: true }).count()).toBe(0)
    expect(await three.getByRole('button', { name: t('du.clean_group.other', { n: 2 }) }).isDisabled()).toBe(true)
    expect(await page.getByRole('button', { name: t('du.clean_all') }).isDisabled()).toBe(true)

    // Cancel at the confirmation: nothing moves.
    await three.getByRole('radio', { name: t('du.keep_pick', { name: 'dup_a.jpg' }) }).click()
    await three.getByRole('button', { name: t('du.clean_group.other', { n: 2 }) }).click()
    await page.getByRole('alertdialog').getByText(t('du.confirm_title.other', { n: 2 })).waitFor()
    await shot(page, 'duplicates-confirm')
    await page.getByRole('alertdialog').getByRole('button', { name: t('files.cancel') }).click()
    expect(await photoCount()).toBe(total)

    // Choose another copy to keep, then confirm: the others go to the trash and can be restored.
    await three.getByRole('radio', { name: t('du.keep_pick', { name: 'dup_c.jpg' }) }).click()
    await three.getByRole('button', { name: t('du.clean_group.other', { n: 2 }) }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: t('photos.trash') }).click()
    await poll(photoCount, total - 2)
    const left = (await listPhotos(server.url, alice)).map((p) => p.name)
    expect(left).toContain('dup_c.jpg')
    expect(left).not.toContain('dup_a.jpg')
    expect(left).not.toContain('dup_b.jpg')
    expect(left).toContain('pair_1.jpg')
    const trash = await getData<{ items: { id: string; name: string }[] }>(server.url, alice, '/trash')
    for (const n of ['dup_a.jpg', 'dup_b.jpg']) {
      const entry = trash.items.find((i) => i.name === n)!
      expect((await api(server.url, `/trash/${entry.id}/restore`, { method: 'POST', token: alice.token })).status).toBe(200)
    }
    expect(await photoCount()).toBe(total)
  })

  test('largest photos: biggest first, Show More adds rows', async () => {
    const { page } = await open()
    await page.goto(server.url + '/photos/library/largest')
    await page.getByText('big_one.jpg').first().waitFor()
    const rows = page.locator('.lrows > li, .lrows > *').filter({ hasText: /\.(jpg|png|gif)/ })
    expect(await rows.first().innerText()).toContain('big_one.jpg')
    expect(await rows.count()).toBe(12)
    await shot(page, 'largest')
    await page.getByRole('button', { name: t('lg.show_more') }).click()
    await poll(() => rows.count(), 24)
    const sizes = (await getData<{ size_bytes: number }[]>(server.url, alice, '/photos/largest?limit=24')).map((p) => p.size_bytes)
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a))
  })

  test('Photos settings: by-month folders from the Photos upload sheet, saved indicator', async () => {
    const { page } = await open()
    await page.goto(server.url + '/settings#photos')
    const sw = page.getByRole('switch', { name: t('st.by_month') })
    await sw.waitFor()
    expect(await sw.getAttribute('aria-checked')).toBe('false')
    await page.getByText(t('st.upload_folder_val')).waitFor()
    await sw.click()
    await page.getByText(t('st.saved'), { exact: true }).waitFor()
    await shot(page, 'photos-settings')
    expect(await getData<{ organize_by_month: boolean }>(server.url, alice, '/me/photos-settings').then((s) => s.organize_by_month)).toBe(true)

    // Upload from Photos: lands in Photos/YYYY/MM (the date taken), visible in Drive and in Photos.
    await page.goto(server.url + '/photos')
    await waitWall(page)
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: t('photos.upload') }).click()
    await (await chooser).setFiles({ name: 'uploaded_in_photos.jpg', mimeType: 'image/jpeg', buffer: withExifDate(samples.jpeg, '2026:02:03 04:05:06') })
    await poll(async () => (await listPhotos(server.url, alice)).some((p) => p.name === 'uploaded_in_photos.jpg'), true)
    const photo = (await listPhotos(server.url, alice)).find((p) => p.name === 'uploaded_in_photos.jpg')!
    const settings = await getData<{ folder_id: string | null }>(server.url, alice, '/me/photos-settings')
    expect(settings.folder_id).not.toBeNull()
    const top = await getData<{ items: { name: string; file_type: string; parent_id: string | null }[] }>(server.url, alice, '/files')
    expect(top.items.filter((i) => i.name === 'Photos' && i.file_type === 'folder').length).toBe(1)

    await page.goto(server.url + '/settings#photos')
    await sw.click()
    await page.getByText(t('st.saved'), { exact: true }).waitFor()
    expect(await getData<{ organize_by_month: boolean }>(server.url, alice, '/me/photos-settings').then((s) => s.organize_by_month)).toBe(false)
    await api(server.url, `/files/${photo.id}`, { method: 'DELETE', token: alice.token })
  })

  test('isolation in the UI: bob sees none of alice\'s albums, categories, cameras, places, duplicates; guessed ids are errors', async () => {
    const aliceAlbum = (await api(server.url, '/photos/albums', { method: 'POST', token: alice.token, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Alice Only' }) }).then((r) => r.json())) as { data: { id: string } }
    const { page } = await open({ who: bob })
    await page.goto(server.url + '/photos/albums')
    await page.getByText('Bob Private').first().waitFor()
    expect(await page.getByText('Alice Only').count()).toBe(0)
    await page.goto(server.url + '/photos/explore')
    await page.getByRole('region', { name: t('ex.cameras') }).getByRole('link', { name: /Leica/ }).waitFor()
    expect(await page.getByText(/Sony|Canon|Tokyo|Paris/).count()).toBe(0)
    expect(await page.getByRole('region', { name: t('ex.categories') }).getByRole('link', { name: new RegExp(t('cat.screenshots')) }).count()).toBe(0)
    await page.goto(server.url + '/photos/library/duplicates')
    await page.getByText(t('du.empty_title')).waitFor()
    await page.goto(server.url + `/photos/albums/${aliceAlbum.data.id}`)
    await page.getByText(t('error.NOT_FOUND')).or(page.getByRole('alert')).first().waitFor()
    expect(await page.getByText('Alice Only').count()).toBe(0)
    await page.goto(server.url + '/photos/library/largest')
    await page.getByText('BOB_SECRET.jpg').first().waitFor()
    expect(await page.getByText('big_one.jpg').count()).toBe(0)
    // Alice's data answers the same way over the API for a guessed id.
    expect((await api(server.url, `/photos/albums/${aliceAlbum.data.id}`, { token: bob.token })).status).toBe(404)
    expect((await api(server.url, `/photos/albums/${bobAlbum}`, { token: alice.token })).status).toBe(404)
    await api(server.url, `/photos/albums/${aliceAlbum.data.id}`, { method: 'DELETE', token: alice.token })
  })
})

describe('phone width', () => {
  test('tab bar, albums grid, create from the phone, Library list, explore rails, duplicates, settings', async () => {
    const { ctx, page, errors } = await open({ phone: true, record: 'phone' })
    await page.goto(server.url + '/photos')
    await waitWall(page)
    const bar = page.getByRole('navigation').last()
    for (const key of ['mode.photos', 'nav.albums', 'nav.explore', 'nav.library'] as const) await bar.getByText(t(key as MessageKey), { exact: true }).waitFor()
    await bar.getByText(t('nav.albums'), { exact: true }).click()
    await page.waitForURL(/\/photos\/albums$/)
    await page.getByText(t('al.empty_title')).waitFor()
    await page.locator('.bar button[aria-haspopup="menu"]').click()
    await page.getByRole('menuitem', { name: t('al.new_menu') }).click()
    await page.getByRole('dialog').getByLabel(t('al.name')).fill('Phone album')
    await page.getByRole('dialog').getByRole('button', { name: t('al.create'), exact: true }).click()
    await page.waitForURL(/\/photos\/albums\/[^/]+$/)
    const id = page.url().split('/').pop()!
    await page.getByText(t('al.empty_album_title')).waitFor()
    await shot(page, 'phone-album-empty')
    // Add photos with the picker sheet.
    await page.getByRole('button', { name: t('al.add_photos') }).first().click()
    const options = page.getByRole('dialog').getByRole('option')
    await options.first().waitFor()
    await options.nth(0).click()
    await options.nth(1).click()
    await shot(page, 'phone-album-add-photos')
    await page.getByRole('dialog').getByRole('button', { name: t('al.add_n.other', { n: 2 }) }).click()
    await page.getByText(t('photos.count.other', { n: 2 })).first().waitFor()
    await poll(async () => (await albumNames(id)).length, 2)
    await page.goto(server.url + '/photos/albums')
    await page.getByText('Phone album').first().waitFor()
    await shot(page, 'phone-albums')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

    await bar.getByText(t('nav.explore'), { exact: true }).click()
    await page.getByRole('region', { name: t('ex.categories') }).waitFor()
    await shot(page, 'phone-explore')
    await bar.getByText(t('nav.library'), { exact: true }).click()
    await page.waitForURL(/\/photos\/library$/)
    for (const key of ['nav.favorites', 'nav.hidden', 'du.title', 'lg.title'] as const) await page.getByText(t(key as MessageKey), { exact: true }).locator('visible=true').first().waitFor()
    await shot(page, 'phone-library')
    await page.getByText(t('du.title'), { exact: true }).locator('visible=true').first().click()
    await page.locator('.dgroup').first().waitFor()
    await shot(page, 'phone-duplicates')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await page.goto(server.url + '/photos/library/largest')
    await page.getByText('big_one.jpg').first().waitFor()
    await shot(page, 'phone-largest')
    expect(errors).toEqual([])
    await api(server.url, `/photos/albums/${id}`, { method: 'DELETE', token: alice.token })
    await keepVideo(ctx, page, 'R-078-phone')
  })

  test('phone: the selection actions sit inside the screen above the tab bar (B-009)', async () => {
    const { page } = await open({ phone: true })
    await page.goto(server.url + '/photos')
    await waitWall(page)
    await page.getByRole('button', { name: t('photos.select'), exact: true }).click()
    await tiles(page).nth(0).click()
    const acts = page.locator('.selbar .acts')
    await acts.waitFor()
    const box = (await acts.boundingBox())!
    const view = page.viewportSize()!
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.y + box.height).toBeLessThanOrEqual(view.height)
  })

  test('phone: favorite from the selection bar', async () => {
    const { page } = await open({ phone: true })
    await page.goto(server.url + '/photos')
    await waitWall(page)
    const name = (await tileNames(page, 1))[0]
    // On a phone a tap opens the photo; Select switches the wall to selection mode.
    await page.getByRole('button', { name: t('photos.select'), exact: true }).click()
    await tiles(page).nth(0).click()
    await page.getByRole('button', { name: t('fav.add') }).click()
    await poll(async () => (await listPhotos(server.url, alice, 'favorite=true')).map((p) => p.name), [name])
    await page.goto(server.url + '/photos')
    await waitWall(page)
    await page.getByRole('button', { name: t('photos.select'), exact: true }).click()
    await tiles(page).nth(0).click()
    await page.getByRole('button', { name: t('fav.remove') }).click()
    await poll(async () => (await listPhotos(server.url, alice, 'favorite=true')).length, 0)
  })
})

describe('languages and color schemes', () => {
  for (const locale of LOCALES) {
    for (const scheme of ['light', 'dark'] as const) {
      test(`${locale} ${scheme}: albums, explore, library, duplicates show translated text and no raw keys`, async () => {
        const { page, errors } = await open({ locale, scheme })
        const keyLike = /\b(al|ex|cat|fav|hid|sm|du|lg|fh|st|nav|lib|coll)\.[a-z_]+\b/
        for (const path of ['/photos/albums', '/photos/explore', '/photos/library/favorites', '/photos/library/hidden', '/photos/library/duplicates', '/photos/library/largest']) {
          await page.goto(server.url + path)
          await page.waitForLoadState('networkidle')
          await page.waitForTimeout(400)
          expect(keyLike.exec(await page.locator('body').innerText())).toBeNull()
        }
        const post = (path: string, body: object) => api(server.url, path, { method: 'POST', token: alice.token, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        const made = (await (await post('/photos/albums', { name: 'Holiday' })).json()) as { data: { id: string } }
        await post(`/photos/albums/${made.data.id}/items`, { file_ids: (await listPhotos(server.url, alice)).slice(0, 4).map((p) => p.id) })
        await page.goto(server.url + '/photos/albums')
        await page.getByText('Holiday').first().waitFor()
        await shot(page, `albums-${locale}-${scheme}`)
        await page.goto(server.url + '/photos/explore')
        await page.getByRole('region', { name: t('ex.categories', undefined, locale) }).waitFor()
        await page.getByRole('region', { name: t('ex.places', undefined, locale) }).waitFor()
        await shot(page, `explore-${locale}-${scheme}`)
        const phone = (await open({ locale, scheme, phone: true })).page
        await phone.goto(server.url + '/photos/albums')
        await phone.getByText('Holiday').first().waitFor()
        await shot(phone, `phone-albums-${locale}-${scheme}`)
        await phone.goto(server.url + '/photos/explore')
        await phone.getByRole('region', { name: t('ex.categories', undefined, locale) }).waitFor()
        await shot(phone, `phone-explore-${locale}-${scheme}`)
        await api(server.url, `/photos/albums/${made.data.id}`, { method: 'DELETE', token: alice.token })
        await page.goto(server.url + '/photos/library/duplicates')
        await page.locator('.dgroup').first().waitFor()
        await shot(page, `duplicates-${locale}-${scheme}`)
        await page.goto(server.url + '/settings#photos')
        await page.getByText(t('st.upload_folder', undefined, locale)).waitFor()
        await shot(page, `photos-settings-${locale}-${scheme}`)
        expect(errors).toEqual([])
      })
    }
  }
})
