// The file area (R-084 New Folder, R-085 drag items onto folders, R-086 click empty space) in a real browser against the real server.
// Chromium only: WebKit is not installed on this machine, so the drag tests have not been run in WebKit.
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import type { Browser, BrowserContext, Page } from 'playwright-core'
import { translate, type Locale } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { launch, startServer, USER_PASSWORD, type Server } from './harness'
import { shot } from './media'
import { api, baseJpegs, exifDate, folder, register, upload, withExifDate, type Account } from './photos_data'

const DESKTOP = { width: 1280, height: 800 }
const PHONE = { width: 390, height: 844 }
const t = (key: MessageKey, params?: Record<string, string | number>, locale: Locale = 'en') => translate(locale, key, params)

let server: Server
let browser: Browser
let alice: Account
let seq = 0

beforeAll(async () => {
  server = await startServer()
  browser = await launch()
  alice = await register(server.url, 'alice', USER_PASSWORD)
})
const opened: BrowserContext[] = []
afterEach(async () => {
  for (const c of opened.splice(0)) await c.close().catch(() => undefined)
})
afterAll(async () => {
  await browser?.close()
  server?.stop()
})

async function open(size = DESKTOP, phone = false): Promise<{ page: Page; errors: string[] }> {
  const ctx = await browser.newContext({ locale: 'en-US', viewport: size, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) })
  ctx.setDefaultTimeout(10_000)
  opened.push(ctx)
  const login = await ctx.request.post(server.url + '/api/v1/auth/login', { data: { identifier: alice.email, password: USER_PASSWORD } })
  expect(login.status()).toBe(200)
  const page = await ctx.newPage()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('status of 401') && errors.push(m.text()))
  return { page, errors }
}

interface Entry {
  id: string
  name: string
  file_type: 'file' | 'folder'
  parent_id: string | null
}
async function ls(parent: string | null): Promise<Entry[]> {
  const r = await api(server.url, `/files${parent ? `?parent_id=${parent}` : ''}`, { token: alice.token })
  return ((await r.json()) as { data: { items: Entry[] } }).data.items
}
const names = async (parent: string | null) => (await ls(parent)).map((e) => e.name).sort()
const text = (name: string, parent: string | null) => upload(server.url, alice, name, Buffer.from('x'), 'text/plain', parent)
/** A fresh folder for one test, so tests do not see each other's items. */
const fresh = (label: string) => folder(server.url, alice, `${label} ${++seq}`)

/** The tile or row whose name is exactly `name`. */
const exact = (page: Page, name: string) =>
  page.locator('.tile, .lrow').filter({ has: page.getByText(name, { exact: true }) }).first()
const toast = (page: Page) => page.locator('.toast')
const gridOf = async (page: Page, id: string | null) => {
  await page.goto(server.url + (id ? `/files/${id}` : '/files'))
  await page.locator('.scroller, .state').first().waitFor()
}
const selected = (page: Page) => page.locator('[aria-selected="true"]')
const viewButton = (page: Page, mode: 'grid' | 'list') => page.getByRole('button', { name: t(mode === 'grid' ? 'files.view.grid' : 'files.view.list'), exact: true })

describe('R-084 New Folder is always available', () => {
  test('empty folder: toolbar and empty-state buttons, inline name, Enter creates, folder is selected and persists', async () => {
    const parent = await fresh('Empty')
    const { page, errors } = await open()
    await gridOf(page, parent)
    await page.getByText(t('files.empty.title')).waitFor()
    expect(await page.getByRole('button', { name: t('files.new_folder') }).count()).toBe(2) // toolbar + empty state
    await page.locator('.btn-new').click()
    const field = page.getByRole('textbox', { name: t('files.rename.label') })
    await field.waitFor()
    expect(await field.evaluate((el: HTMLInputElement) => document.activeElement === el && el.selectionStart === 0 && el.selectionEnd === el.value.length)).toBe(true)
    expect(await field.inputValue()).toBe(t('files.untitled_folder'))
    await shot(page, 'R-084-new-folder-empty-field')
    await page.keyboard.type('Reports')
    await page.keyboard.press('Enter')
    await selected(page).waitFor() // the folder just created is selected
    await exact(page, 'Reports').waitFor()
    expect(await selected(page).count()).toBe(1)
    expect(await names(parent)).toEqual(['Reports'])
    await page.reload()
    await exact(page, 'Reports').waitFor()
    expect(errors).toEqual([])
  })

  test('folder with 120 items: toolbar, N key and the empty-area menu all create; Esc cancels without a request', async () => {
    const parent = await fresh('Full')
    for (let i = 0; i < 120; i += 8) await Promise.all(Array.from({ length: 8 }, (_, k) => text(`f${String(i + k).padStart(3, '0')}.txt`, parent)))
    const { page, errors } = await open()
    await gridOf(page, parent)
    await page.locator('.tile').first().waitFor()
    await page.evaluate(() => (document.querySelector('.scroller')!.scrollTop = 4000)) // placeholder must scroll back into view
    // toolbar
    await page.locator('.btn-new').click()
    const field = page.getByRole('textbox', { name: t('files.rename.label') })
    await field.waitFor()
    expect(await field.evaluate((el) => el.getBoundingClientRect().top >= 0)).toBe(true)
    await shot(page, 'R-084-new-folder-full-folder')
    await page.keyboard.press('Escape')
    await field.waitFor({ state: 'detached' })
    expect((await ls(parent)).filter((e) => e.file_type === 'folder').length).toBe(0) // no request was sent
    // N key
    await page.locator('.scroller').click({ position: { x: 5, y: 5 } })
    await page.keyboard.press('n')
    await field.waitFor()
    await page.keyboard.type('From key')
    await page.keyboard.press('Enter')
    await exact(page, 'From key').waitFor()
    // area menu on blank space (right-click clears the selection first)
    // the scroll must be over before the menu opens: a right-click menu closes when the area under it scrolls
    await page.evaluate(() => {
      document.querySelector('.scroller')!.scrollTop = 0
      return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    })
    const box = (await page.locator('.scroller').boundingBox())!
    await page.mouse.click(box.x + 8, box.y + 8, { button: 'right' })
    const menu = page.getByRole('menu')
    await menu.waitFor()
    expect(await selected(page).count()).toBe(0)
    expect(await menu.getByRole('menuitem').allInnerTexts()).toEqual([t('files.new_folder'), t('upload.files'), t('upload.folder'), t('files.select_all')])
    await shot(page, 'R-084-area-menu')
    await menu.getByRole('menuitem', { name: t('files.new_folder') }).click()
    await field.waitFor()
    await page.keyboard.type('From menu')
    await page.keyboard.press('Enter')
    await exact(page, 'From menu').waitFor()
    expect((await names(parent)).filter((n) => n.startsWith('From')).length).toBe(2)
    expect(errors).toEqual([])
  })

  test('a duplicate name is shown as the server renames it, and list view works too', async () => {
    const parent = await fresh('Dup')
    await folder(server.url, alice, 'Same', parent)
    const { page } = await open()
    await gridOf(page, parent)
    await viewButton(page, 'list').click()
    await page.locator('.btn-new').click()
    await page.keyboard.type('Same')
    await page.keyboard.press('Enter')
    await page.locator('.lrow[aria-selected="true"]').waitFor()
    const all = await names(parent)
    expect(all.length).toBe(2)
    const renamed = all.find((n) => n !== 'Same')!
    expect(renamed.startsWith('Same')).toBe(true)
    await page.locator('.lrow[aria-selected="true"] .rn-name').filter({ hasText: renamed }).waitFor()
  })

  test('phone: no toolbar button, the add menu has New Folder', async () => {
    const parent = await fresh('Phone')
    await text('a.txt', parent)
    const { page } = await open(PHONE, true)
    await gridOf(page, parent)
    expect(await page.locator('.btn-new').isVisible()).toBe(false)
    await page.getByRole('button', { name: t('upload.menu') }).tap()
    await shot(page, 'R-084-phone-add-menu')
    await page.getByRole('menuitem', { name: t('files.new_folder') }).tap()
    await page.getByRole('textbox', { name: t('files.rename.label') }).waitFor()
    await page.keyboard.type('Phone dir')
    await page.keyboard.press('Enter')
    await exact(page, 'Phone dir').waitFor()
    expect(await names(parent)).toEqual(['Phone dir', 'a.txt'])
  })

  test('not offered in the Trash or in search results', async () => {
    const parent = await fresh('NoNew')
    await text('findme.txt', parent)
    const { page } = await open()
    await page.goto(server.url + '/trash')
    await page.getByRole('heading', { name: t('trash.title'), level: 1 }).waitFor()
    expect(await page.getByRole('button', { name: t('files.new_folder') }).count()).toBe(0)
    await page.goto(server.url + '/files?q=findme')
    await page.locator('.tile, .lrow').first().waitFor()
    expect(await page.locator('.btn-new').count()).toBe(0)
    await page.keyboard.press('n')
    expect(await page.getByRole('textbox', { name: t('files.rename.label') }).count()).toBe(0)
  })

  test('a name with a slash is refused in the field', async () => {
    const parent = await fresh('Slash')
    const { page } = await open()
    await gridOf(page, parent)
    await page.locator('.btn-new').click()
    await page.keyboard.type('a/b')
    expect(await page.getByRole('textbox', { name: t('files.rename.label') }).inputValue()).toBe('ab')
    await page.getByText(t('files.name_slash')).waitFor()
  })
})

describe('R-085 drag items onto folders', () => {
  /** Parent with a folder "Target" and the given files. */
  async function scene(label: string, files: string[], extraFolders: string[] = []) {
    const parent = await fresh(label)
    const target = await folder(server.url, alice, 'Target', parent)
    for (const f of extraFolders) await folder(server.url, alice, f, parent)
    for (const f of files) await text(f, parent)
    return { parent, target }
  }

  test('a file onto a folder tile: it leaves the view, the move is real after a reload, Undo brings it back selected', async () => {
    const { parent, target } = await scene('DragFile', ['photo-a.txt', 'photo-b.txt'])
    const { page, errors } = await open()
    await gridOf(page, parent)
    await exact(page, 'photo-a.txt').waitFor()
    await exact(page, 'photo-a.txt').dragTo(exact(page, 'Target'))
    await toast(page).filter({ hasText: t('files.moved_one', { name: 'photo-a.txt', folder: 'Target' }) }).waitFor()
    expect(await exact(page, 'photo-a.txt').count()).toBe(0)
    await shot(page, 'R-085-moved-toast')
    await page.reload()
    await exact(page, 'photo-b.txt').waitFor()
    expect(await exact(page, 'photo-a.txt').count()).toBe(0)
    expect(await names(target)).toEqual(['photo-a.txt'])
    // Undo
    await exact(page, 'Target').dblclick()
    await exact(page, 'photo-a.txt').waitFor()
    await page.goBack()
    await exact(page, 'photo-b.txt').waitFor()
    await exact(page, 'photo-b.txt').dragTo(exact(page, 'Target'))
    await toast(page).getByRole('button', { name: t('files.undo') }).click()
    await exact(page, 'photo-b.txt').waitFor()
    expect(await names(parent)).toContain('photo-b.txt')
    expect(await names(target)).toEqual(['photo-a.txt'])
    expect(await selected(page).count()).toBe(1)
    expect(errors).toEqual([])
  })

  test('a folder onto a folder, in list view', async () => {
    const { parent, target } = await scene('DragFolder', [], ['Inner'])
    const { page } = await open()
    await gridOf(page, parent)
    await viewButton(page, 'list').click()
    await exact(page, 'Inner').dragTo(exact(page, 'Target'))
    await toast(page).filter({ hasText: t('files.moved_one', { name: 'Inner', folder: 'Target' }) }).waitFor()
    expect((await ls(target)).map((e) => e.name)).toEqual(['Inner'])
  })

  test('a multi-selection moves as one with one combined toast', async () => {
    const { parent, target } = await scene('DragMany', ['m1.txt', 'm2.txt', 'm3.txt'])
    const { page } = await open()
    await gridOf(page, parent)
    await exact(page, 'm1.txt').click()
    await exact(page, 'm2.txt').click({ modifiers: ['Shift'] })
    await exact(page, 'm3.txt').click({ modifiers: ['Shift'] })
    expect(await selected(page).count()).toBe(3)
    await exact(page, 'm2.txt').dragTo(exact(page, 'Target'))
    await toast(page).filter({ hasText: t('files.moved_n', { n: 3, folder: 'Target' }) }).waitFor()
    expect(await names(target)).toEqual(['m1.txt', 'm2.txt', 'm3.txt'])
    expect(await selected(page).count()).toBe(0)
  })

  test('a breadcrumb segment and the sidebar Files are drop targets; the current folder is not', async () => {
    const { parent, target } = await scene('DragUp', [])
    await text('deep.txt', target)
    await text('deeper.txt', target)
    const { page } = await open()
    await gridOf(page, target)
    await exact(page, 'deep.txt').dragTo(page.locator('.crumbs a', { hasText: new RegExp(`^DragUp \\d+$`) }))
    await toast(page).filter({ hasText: t('files.moved_one', { name: 'deep.txt', folder: (await ls(null)).find((e) => e.id === parent)!.name }) }).waitFor()
    expect(await names(parent)).toContain('deep.txt')
    await exact(page, 'deeper.txt').dragTo(page.locator('.side a.navi', { hasText: t('nav.files') }))
    await toast(page).filter({ hasText: t('files.moved_one', { name: 'deeper.txt', folder: t('nav.files') }) }).waitFor()
    expect(await names(null)).toContain('deeper.txt')
    expect(await names(target)).toEqual([])
  })

  test('highlight and label while over a folder, not-allowed over itself, nothing on empty space, no upload overlay', async () => {
    const { parent } = await scene('DragLook', ['look.txt'], ['Self'])
    const { page } = await open()
    await gridOf(page, parent)
    const file = exact(page, 'look.txt')
    const targetBox = (await exact(page, 'Target').boundingBox())!
    const fileBox = (await file.boundingBox())!
    await page.mouse.move(fileBox.x + 60, fileBox.y + 60)
    await page.mouse.down()
    await page.mouse.move(fileBox.x + 100, fileBox.y + 90, { steps: 4 })
    await page.mouse.move(targetBox.x + 60, targetBox.y + 60, { steps: 8 })
    await exact(page, 'Target').and(page.locator('.drop-ok')).waitFor()
    expect(await page.locator('.drop').count()).toBe(0) // the OS-file overlay never shows for an internal drag
    expect(await file.evaluate((el) => el.classList.contains('dragging'))).toBe(true)
    await page.locator('.dtip').filter({ hasText: t('files.drop.into', { folder: 'Target' }) }).waitFor()
    await shot(page, 'R-085-drop-target-highlight')
    // back over the dragged file's own place / empty space: no highlight
    const scroller = (await page.locator('.scroller').boundingBox())!
    await page.mouse.move(scroller.x + scroller.width - 30, scroller.y + scroller.height - 30, { steps: 6 })
    expect(await page.locator('.drop-ok').count()).toBe(0)
    await page.mouse.up()
    await page.waitForTimeout(300)
    expect(await names(parent)).toContain('look.txt')
    expect(await toast(page).count()).toBe(0)
    expect(await file.evaluate((el) => el.classList.contains('dragging'))).toBe(false)
    // a folder over itself
    const self = exact(page, 'Self')
    const selfBox = (await self.boundingBox())!
    await page.mouse.move(selfBox.x + 60, selfBox.y + 60)
    await page.mouse.down()
    await page.mouse.move(selfBox.x + 70, selfBox.y + 70, { steps: 3 })
    await page.mouse.move(selfBox.x + 62, selfBox.y + 62, { steps: 3 })
    await page.locator('.dtip.no').filter({ hasText: t('files.drop.self') }).waitFor()
    expect(await page.locator('.drop-ok').count()).toBe(0)
    await shot(page, 'R-085-not-allowed-self')
    await page.mouse.up()
    await page.waitForTimeout(300)
    expect(await names(parent)).toContain('Self')
    expect(await toast(page).count()).toBe(0)
  })

  test('a name that already exists in the target is refused: the file stays and the toast says so', async () => {
    const { parent, target } = await scene('DragClash', ['same.txt', 'other.txt'])
    await text('same.txt', target)
    const { page } = await open()
    await gridOf(page, parent)
    await exact(page, 'same.txt').click()
    await exact(page, 'other.txt').click({ modifiers: ['Shift'] })
    await exact(page, 'same.txt').dragTo(exact(page, 'Target'))
    await toast(page).filter({ hasText: t('files.moved_partial', { n: 1, m: 2, folder: 'Target' }) }).waitFor()
    await toast(page).getByText(t('files.not_moved_exists', { k: 1 })).waitFor()
    await shot(page, 'R-085-name-clash-toast')
    await exact(page, 'same.txt').waitFor() // never lost
    expect(await names(parent)).toContain('same.txt')
    expect(await names(target)).toEqual(['other.txt', 'same.txt'])
    await toast(page).getByRole('button', { name: t('files.show') }).click()
    expect(await selected(page).count()).toBe(1)
  })

  test('files dragged in from the OS still show the upload overlay and upload', async () => {
    const parent = await fresh('OsDrop')
    await text('keep.txt', parent)
    const { page } = await open()
    await gridOf(page, parent)
    await page.evaluate(() => {
      const dt = new DataTransfer()
      dt.items.add(new File(['hello'], 'from-os.txt', { type: 'text/plain' }))
      const target = document.querySelector('.fpage')!
      target.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt }))
      target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }))
      ;(window as unknown as { __dt: DataTransfer }).__dt = dt
    })
    await page.locator('.drop').waitFor()
    await page.evaluate(() => {
      const dt = (window as unknown as { __dt: DataTransfer }).__dt
      document.querySelector('.fpage')!.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }))
    })
    await exact(page, 'from-os.txt').waitFor({ timeout: 15_000 })
    expect(await names(parent)).toEqual(['from-os.txt', 'keep.txt'])
  })

  test('the Move button and its picker still work (keyboard and touch path)', async () => {
    const { parent, target } = await scene('Picker', ['via-picker.txt'])
    const { page } = await open()
    await gridOf(page, parent)
    await exact(page, 'via-picker.txt').click()
    await page.getByRole('button', { name: t('files.move'), exact: true }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('heading', { name: t('files.move.title_one', { name: 'via-picker.txt' }) }).waitFor()
    await dialog.getByRole('button', { name: (await ls(null)).find((e) => e.id === parent)!.name }).click()
    await dialog.getByRole('button', { name: 'Target' }).click()
    await dialog.getByRole('button', { name: t('files.move.here') }).click()
    await toast(page).filter({ hasText: t('files.moved_one', { name: 'via-picker.txt', folder: 'Target' }) }).waitFor()
    expect(await names(target)).toEqual(['via-picker.txt'])
  })

  test('a tile being renamed is not draggable, so its text can be selected', async () => {
    const { parent } = await scene('Rename', ['rn.txt'])
    const { page } = await open()
    await gridOf(page, parent)
    await exact(page, 'rn.txt').click()
    await page.keyboard.press('F2')
    await page.getByRole('textbox', { name: t('files.rename.label') }).waitFor()
    expect(await page.locator('.tile[draggable="true"]').filter({ has: page.locator('input') }).count()).toBe(0)
  })
})

describe('R-086 click empty space to deselect', () => {
  async function items(label: string, n = 4) {
    const parent = await fresh(label)
    for (let i = 0; i < n; i++) await text(`it${i}.txt`, parent)
    return parent
  }
  const blank = async (page: Page) => {
    const box = (await page.locator('.scroller').boundingBox())!
    return { x: box.x + box.width - 14, y: box.y + box.height - 20 }
  }

  for (const mode of ['grid', 'list'] as const) {
    test(`${mode}, desktop: blank click and Esc deselect; items, bars and menus do not`, async () => {
      const parent = await items(`Desel ${mode}`)
      const { page } = await open()
      await gridOf(page, parent)
      await viewButton(page, mode).click()
      const first = exact(page, 'it0.txt')
      await first.click()
      expect(await selected(page).count()).toBe(1)
      // does not deselect
      await exact(page, 'it1.txt').click({ modifiers: ['Meta'] })
      expect(await selected(page).count()).toBe(2)
      await page.locator('.selbar .count').click()
      expect(await selected(page).count()).toBe(2)
      const spot = await blank(page)
      for (const key of ['Shift', 'Meta']) {
        await page.keyboard.down(key)
        await page.mouse.click(spot.x, spot.y)
        await page.keyboard.up(key)
      }
      expect(await selected(page).count()).toBe(2)
      await page.mouse.move(spot.x, spot.y)
      await page.mouse.down()
      await page.mouse.move(spot.x - 60, spot.y - 60, { steps: 5 })
      await page.mouse.up()
      // a drag from blank space is a selection box (R-098, R-105) that touches no item, so it replaces the selection with nothing
      expect(await selected(page).count()).toBe(0)
      await exact(page, 'it1.txt').click()
      await exact(page, 'it2.txt').click({ modifiers: ['Meta'] })
      await first.click({ button: 'right' })
      await page.getByRole('menu').waitFor()
      await page.mouse.click(spot.x, spot.y) // closes the menu (and, being outside it, is a normal blank click)
      await page.waitForTimeout(100)
      // deselects
      await page.mouse.click(spot.x, spot.y)
      await page.locator('.selbar').waitFor({ state: 'detached' })
      expect(await selected(page).count()).toBe(0)
      await exact(page, 'it2.txt').click()
      await page.keyboard.press('Escape')
      await page.locator('.selbar').waitFor({ state: 'detached' })
      await shot(page, `R-086-${mode}-deselected`)
    })
  }

  test('grid: the gap between tiles is empty space too', async () => {
    const parent = await items('DeselGap', 6)
    const { page } = await open()
    await gridOf(page, parent)
    const a = (await exact(page, 'it0.txt').boundingBox())!
    await exact(page, 'it0.txt').click()
    expect(await selected(page).count()).toBe(1)
    await page.mouse.click(a.x + a.width + 8, a.y + a.height / 2) // 16 px column gap
    await page.locator('.selbar').waitFor({ state: 'detached' })
  })

  test('phone: a tap on empty space deselects, a tap on an item or the action bar does not', async () => {
    const parent = await items('DeselPhone', 2)
    const { page } = await open(PHONE, true)
    await gridOf(page, parent)
    await page.getByRole('button', { name: t('files.select_item', { name: 'it0.txt' }) }).tap()
    await page.getByRole('button', { name: t('files.select_item', { name: 'it1.txt' }) }).tap()
    expect(await selected(page).count()).toBe(2)
    await page.locator('.selbar .count').tap()
    expect(await selected(page).count()).toBe(2)
    const last = (await exact(page, 'it1.txt').boundingBox())!
    await page.touchscreen.tap(last.x + last.width / 2, last.y + last.height + 40) // below the last row, above the floating action bar
    await page.locator('.selbar').waitFor({ state: 'detached' })
    expect(await selected(page).count()).toBe(0)
    await shot(page, 'R-086-phone-deselected')
  })

  test('Photos: a click on empty space clears the selection and keeps the selection mode until Done', async () => {
    const bases = await baseJpegs(browser)
    const parent = await fresh('Pics')
    for (let i = 0; i < 6; i++) await upload(server.url, alice, `P${i}.jpg`, withExifDate(bases[i % bases.length], exifDate(i)), 'image/jpeg', parent)
    const { page } = await open()
    await page.goto(server.url + '/photos')
    const photos = page.locator('.ph[role="option"]')
    await photos.first().waitFor()
    await page.getByRole('button', { name: t('photos.select'), exact: true }).click() // selection mode ("Select")
    await photos.nth(0).click()
    await photos.nth(1).locator('.tk').click() // a plain click replaces the selection (R-105), the round tick adds
    expect(await page.locator('.ph[aria-selected="true"]').count()).toBe(2)
    const box = (await page.locator('.pscroll').boundingBox())!
    await page.mouse.click(box.x + box.width / 2, box.y + box.height - 20) // below the last row
    await page.waitForFunction(() => document.querySelectorAll('.ph[aria-selected="true"]').length === 0)
    // the selection mode stays (the Done button is still there), a click on a photo selects it
    await page.getByRole('button', { name: t('photos.done') }).waitFor()
    await photos.nth(2).click()
    await page.waitForFunction(() => document.querySelectorAll('.ph[aria-selected="true"]').length === 1)
    await page.mouse.move(box.x + box.width / 2, box.y + box.height - 20)
    await page.mouse.down()
    await page.mouse.move(box.x + 300, box.y + box.height - 60, { steps: 5 })
    await page.mouse.up()
    expect(await page.locator('.ph[aria-selected="true"]').count()).toBe(1) // a drag from empty space is not a click
    await shot(page, 'R-086-photos-selection')
  })
})
