// R-125(c) layout faults of Photos and the previews, measured in Chromium and WebKit against the real server:
// design/reviews/R-125-photos-layout.md, R-125-previews-layout.md and R-125-lightbox-strip-layout.md. The video and the song need ffmpeg.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import type { Browser, BrowserContext, Locator, Page } from 'playwright-core'
import { translate } from '../../ui/src/i18n/locale'
import type { MessageKey } from '../../ui/src/i18n/messages/en'
import { ENGINES, launch, startServer, USER_PASSWORD, type Engine, type Server } from './harness'
import { clip, shot } from './media'
import { api, baseJpegs, folder, register, upload, withExifDate, type Account } from './photos_data'

const t = (key: MessageKey, params?: Record<string, string | number>) => translate('en', key, params)
const SUB = 'r125_layout'

let server: Server
let alice: Account
let albumId = ''
let base: Buffer
let wideAlbum = ''
let trip = ''
let tenth = ''
let shareToken = ''
let song = { id: '', token: '' }
const browsers = new Map<Engine, Browser>()
const opened: BrowserContext[] = []

const post = (path: string, body: unknown) =>
  api(server.url, path, { method: 'POST', token: alice.token, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

beforeAll(async () => {
  server = await startServer()
  for (const engine of ENGINES) browsers.set(engine, await launch(engine))
  const bases = await baseJpegs(browsers.get('chromium')!)
  alice = await register(server.url, 'alice', USER_PASSWORD)
  base = bases[1]
  trip = await folder(server.url, alice, 'Trip')
  const photos: string[] = []
  for (let i = 0; i < 12; i++) photos.push(await upload(server.url, alice, `IMG_${String(i + 1).padStart(2, '0')}.jpg`, withExifDate(bases[i % bases.length], `2026:11:${String(i + 1).padStart(2, '0')} 10:00:00`), 'image/jpeg', trip))
  tenth = photos[9]
  albumId = ((await (await post('/photos/albums', { name: 'Summer' })).json()) as { data: { id: string } }).data.id
  expect((await post(`/photos/albums/${albumId}/items`, { file_ids: photos.slice(0, 4) })).ok).toBe(true)
  expect((await post('/photos/favorites', { file_ids: photos.slice(0, 2) })).ok).toBe(true)
  const scratch = mkdtempSync(join(tmpdir(), 'ch-r125-layout-'))
  const video = await upload(server.url, alice, 'film.webm', clip(scratch, 'film.webm', 'navy', 440), 'video/webm')
  const tone = join(scratch, 'song.mp3')
  expect(spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=f=300:d=40', '-metadata', 'title=A rather long song title for the phone', '-metadata', 'artist=The Band', '-metadata', 'album=The Album', tone]).status).toBe(0)
  const large = join(scratch, 'wide.jpg')
  expect(spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=teal:s=1600x1200', '-frames:v', '1', large]).status).toBe(0)
  const wide = await upload(server.url, alice, 'wide.jpg', readFileSync(large), 'image/jpeg')
  wideAlbum = ((await (await post('/photos/albums', { name: 'Wide' })).json()) as { data: { id: string } }).data.id
  expect((await post(`/photos/albums/${wideAlbum}/items`, { file_ids: [wide] })).ok).toBe(true)
  const audio = await upload(server.url, alice, 'song.mp3', readFileSync(tone), 'audio/mpeg')
  rmSync(scratch, { recursive: true, force: true })
  // A day of an earlier year, at the end of the timeline: its day header carries the year.
  for (let i = 0; i < 3; i++) await upload(server.url, alice, `old-${i}.jpg`, withExifDate(bases[i], `2024:12:14 1${i}:00:00`), 'image/jpeg')
  const share = async (id: string) => ((await (await post('/shares', { file_id: id, type: 'public' })).json()) as { data: { token: string } }).data.token
  shareToken = await share(video)
  song = { id: audio, token: await share(audio) }
}, 180_000)

afterEach(async () => {
  for (const context of opened.splice(0)) await context.close()
})
afterAll(async () => {
  for (const browser of browsers.values()) await browser.close()
  server?.stop()
})

async function open(engine: Engine, width: number, path: string, locale = 'en-US'): Promise<Page> {
  const ctx = await browsers.get(engine)!.newContext({ locale, viewport: { width, height: 800 } })
  ctx.setDefaultTimeout(10_000)
  opened.push(ctx)
  expect((await ctx.request.post(server.url + '/api/v1/auth/login', { data: { identifier: alice.email, password: USER_PASSWORD } })).status()).toBe(200)
  const page = await ctx.newPage()
  await page.goto(server.url + path)
  return page
}

/** WebKit on a locked screen delivers the mouse to the wrong place, so there the event is dispatched (see r113.test.ts). */
const press = (engine: Engine, target: Locator) => (engine === 'webkit' ? target.dispatchEvent('click') : target.click())
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

interface Box {
  x: number
  y: number
  w: number
  h: number
}
const boxes = (target: Locator): Promise<Box[]> =>
  target.evaluateAll((elements) =>
    elements
      .filter((e) => e.checkVisibility())
      .map((e) => {
        const r = e.getBoundingClientRect()
        return { x: r.x, y: r.y, w: r.width, h: r.height }
      }),
  )
const insideWidth = (list: Box[], width: number) => list.filter((b) => b.x < -0.5 || b.x + b.w > width + 0.5)
const overlapping = (list: Box[]) => list.filter((a, i) => list.some((b, j) => i < j && a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5))

async function selectFirst(engine: Engine, page: Page): Promise<void> {
  await page.locator('.ph img.in').first().waitFor()
  await press(engine, button(page, t('photos.select')))
  await press(engine, page.locator('.ph .tk').first())
  await page.locator('.photos-acts .abtn:not([disabled])').first().waitFor()
}

describe.each(ENGINES)('%s', (engine) => {
  test('PH-1: the smart album dialog can be read', async () => {
    const page = await open(engine, 1280, '/photos/albums')
    await press(engine, button(page, t('co.new')).first())
    await press(engine, page.getByRole('menuitem', { name: t('al.new_smart') }))
    const name = page.getByRole('dialog').locator('input.input')
    await name.waitFor()
    await page.waitForTimeout(500)
    // Nothing lies over the name field, and no row label is taller than the dialog's rows.
    expect(await name.evaluate((e) => {
      const r = e.getBoundingClientRect()
      return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === e
    })).toBe(true)
    expect(Math.max(...(await boxes(page.locator('.srow-lb'))).map((b) => b.h))).toBeLessThan(60)
    await shot(page, `smart-${engine}`, SUB)
  })

  for (const width of [800, 1280]) {
    test(`PH-18: at ${width} px the toolbar stays on top wherever the timeline is scrolled`, async () => {
      const page = await open(engine, width, '/photos')
      await page.locator('.ph img.in').first().waitFor()
      const hidden = await page.locator('.pscroll').evaluate(async (scroller) => {
        const found: string[] = []
        for (let at = 0; at <= Math.min(5000, scroller.scrollHeight - scroller.clientHeight); at += 11) {
          scroller.scrollTop = at
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
          for (const control of document.querySelectorAll('.photos .bar button, .photos .bar h1')) {
            if (!control.checkVisibility()) continue
            const r = control.getBoundingClientRect()
            const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
            if (!control.contains(top)) found.push(`${at}: ${control.textContent || control.getAttribute('aria-label')}`)
          }
        }
        return found
      })
      expect(hidden).toEqual([])
    }, 60_000)
  }

  // Six actions (a favorite is selected, in an album) in the narrowest desktop windows.
  test('PH-19: the count can be read and Done is inside the window from 1100 px up', async () => {
    const page = await open(engine, 1100, `/photos/albums/${albumId}`)
    await page.locator('.ph img.in').first().waitFor()
    await press(engine, button(page, t('photos.select')))
    await press(engine, page.locator('.ph .tk').first()) // the oldest photo, a favorite
    await page.locator('.photos-acts').getByRole('button', { name: t('fav.remove'), exact: true }).waitFor()
    for (const width of [1100, 1180, 1280, 1310, 1360, 1680]) {
      await page.setViewportSize({ width, height: 800 })
      await page.waitForTimeout(300)
      const count = await page.locator('.photos .selbar .count').evaluate((e) => ({ shown: e.clientWidth, needed: e.scrollWidth }))
      expect({ width, cut: count.needed - count.shown, readable: count.shown > 60 }).toEqual({ width, cut: 0, readable: true })
      expect({ width, out: insideWidth(await boxes(page.locator('.photos .selbar button, .photos .selbar .count')), width) }).toEqual({ width, out: [] })
      await shot(page, `selbar-${width}-${engine}`, SUB)
    }
  })

  // The count then names the day too, the longest it gets.
  test('PH-21: with a day of an earlier year ticked, Done stays inside the window', async () => {
    for (const [browserLocale, locale] of [['en-US', 'en'], ['zh-TW', 'zh-Hant']] as const) {
      const page = await open(engine, 1100, '/photos', browserLocale)
      await page.locator('.ph img.in').first().waitFor()
      await press(engine, button(page, translate(locale, 'photos.select')))
      await page.locator('.pscroll').evaluate((e) => (e.scrollTop = e.scrollHeight))
      await press(engine, page.locator('.phdrs [role=checkbox][aria-label*="2024"]'))
      await page.locator('.photos .selbar .count', { hasText: '2024' }).waitFor()
      for (const width of [1100, 700]) {
        await page.setViewportSize({ width, height: 800 })
        await page.waitForTimeout(300)
        const [done] = await boxes(page.locator('.photos .selbar').getByRole('button', { name: translate(locale, 'photos.done'), exact: true }))
        const count = (await boxes(page.locator('.photos .selbar .count')))[0].w
        expect({ locale, width, past: Math.max(0, Math.round(done.x + done.w - width)), readable: count > 60 }).toEqual({ locale, width, past: 0, readable: true })
        await shot(page, `selbar-day-${locale}-${width}-${engine}`, SUB)
      }
    }
  })

  test('PH-20: on a tablet, entering selection moves no photo', async () => {
    for (const width of [800, 900]) {
      const page = await open(engine, width, '/photos')
      await page.locator('.ph img.in').first().waitFor()
      await page.waitForTimeout(500)
      const [before] = await boxes(page.locator('.ph').first())
      await press(engine, button(page, t('photos.select')))
      await page.locator('.bar.sel').waitFor()
      await page.waitForTimeout(500)
      expect((await boxes(page.locator('.ph').first()))[0].y).toBe(before.y)
    }
  })

  test('PH-13: entering selection moves no photo on a phone', async () => {
    const page = await open(engine, 390, '/photos')
    await page.locator('.ph img.in').first().waitFor()
    await page.waitForTimeout(500)
    const [before] = await boxes(page.locator('.ph').first())
    await press(engine, button(page, t('photos.select')))
    await page.locator('.bar.sel').waitFor()
    await page.waitForTimeout(500)
    expect((await boxes(page.locator('.ph').first()))[0].y).toBe(before.y)
  })

  test('the Cancel button of a sheet is filled, "Unfavorite" stays one word, Clean Up has air', async () => {
    const page = await open(engine, 390, `/photos/albums/${albumId}`)
    await selectFirst(engine, page)
    const label = page.locator('.photos-acts .abtn span', { hasText: t('fav.remove_short') })
    // One line: the word is not broken.
    expect(await label.evaluate((e) => { const range = document.createRange(); range.selectNodeContents(e); return range.getClientRects().length })).toBe(1)
    expect(await label.evaluate((e) => e.scrollWidth <= e.parentElement!.clientWidth)).toBe(true)
    await press(engine, page.locator('.photos-acts').getByRole('button', { name: t('al.add_to'), exact: true }))
    const cancel = page.getByRole('dialog').getByRole('button', { name: t('files.cancel'), exact: true })
    await cancel.waitFor()
    expect(await cancel.evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)')
    await page.goto(server.url + '/photos/library')
    const heading = page.locator('.lib-label')
    await heading.waitFor()
    const [above] = await boxes(page.locator('.lgroup').first())
    const [own] = await boxes(heading)
    expect(Math.round(own.y - above.y - above.h)).toBe(22)
  })

  test('PH-2: every button of the phone lightbox is inside the window', async () => {
    const page = await open(engine, 390, '/photos')
    await page.locator('.ph img.in').first().waitFor()
    await press(engine, page.locator('.ph').first())
    if (!(await page.locator('.lightbox').count())) await page.locator('.ph').first().press('Enter')
    await page.locator('.lightbox').waitFor()
    await page.waitForTimeout(500)
    const shown = await boxes(page.locator('.lb-top .ibtn, .lb-bottom button, .lb-bottom a'))
    expect(await boxes(page.locator('.lb-top .ibtn'))).toHaveLength(4) // back, heart, album, More
    expect(insideWidth(shown, 390)).toEqual([])
    expect((await boxes(page.locator('.lb-top .d')))[0].h).toBeLessThan(30)
    await shot(page, `lightbox-phone-${engine}`, SUB)
  })

  const openViewer = async (page: Page, at = 0) => {
    const tile = page.locator('.ph').nth(at)
    await tile.locator('img.in').waitFor()
    await press(engine, tile)
    if (await page.evaluate(() => matchMedia('(min-width: 700px)').matches)) await tile.dispatchEvent('dblclick')
    await page.locator('.lightbox').waitFor()
  }

  test('LS-1: after Undo the viewer still hears the keys', async () => {
    const page = await open(engine, 1280, '/photos')
    await openViewer(page)
    await press(engine, page.locator('.lb-top').getByRole('button', { name: t('photos.trash') }))
    await press(engine, button(page, t('files.undo')))
    expect(await page.evaluate(() => !!document.activeElement?.closest('.lightbox'))).toBe(true)
    await page.keyboard.press('Escape')
    await page.locator('.lightbox').waitFor({ state: 'detached' })
  })

  test('LS-2 and LS-4: no arrow on a phone photo, and Close is at the end of the info sheet', async () => {
    const page = await open(engine, 390, '/photos')
    await openViewer(page, 1)
    expect(await boxes(page.locator('.lb-arrow'))).toEqual([])
    await press(engine, page.locator('.lb-bottom').getByRole('button', { name: t('photos.info') }))
    const close = page.locator('.lb-info .lb-x')
    await close.waitFor()
    await page.waitForTimeout(500)
    const [x] = await boxes(close)
    expect(390 - x.x - x.w).toBeLessThan(24)
    await shot(page, `info-phone-${engine}`, SUB)
    // The words themselves: a label's box is as wide as the sheet.
    const words = await page.locator('.lb-info dt, .lb-info dd').evaluateAll((elements) =>
      elements.flatMap((e) => {
        const range = document.createRange()
        range.selectNodeContents(e)
        return [...range.getClientRects()].map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height }))
      }),
    )
    expect(words.filter((w) => overlapping([x, w]).length > 0)).toEqual([])
  })

  test('LS-3, LS-5 and LS-6: with Info open on a tablet the photo keeps its room and nothing shows through', async () => {
    const page = await open(engine, 800, `/photos/albums/${wideAlbum}`)
    await openViewer(page)
    await press(engine, page.locator('.lb-top .info-btn'))
    await page.waitForTimeout(800)
    const [stage] = await boxes(page.locator('.lb-stage'))
    const photo = page.locator('.lb-box')
    const [shown] = await boxes(photo)
    expect(stage.w - shown.w).toBeLessThanOrEqual(33)
    expect(await photo.evaluate((e) => getComputedStyle(e).boxShadow)).toBe('none')
    expect(await page.locator('.lb-stage').evaluate((e) => getComputedStyle(e).overflow)).toBe('clip')
    // LS-7: the viewer is dark in the light appearance too, and so is its link colour.
    expect(await page.locator('.lightbox').evaluate((e) => getComputedStyle(e).getPropertyValue('--accent').trim())).toBe('#64b5ff')
    await shot(page, `info-800-${engine}`, SUB)
  })

  test('LS-9: a photo trashed in the viewer leaves the selection', async () => {
    const id = await upload(server.url, alice, `gone-${engine}.jpg`, withExifDate(base, '2027:01:01 10:00:00'), 'image/jpeg')
    const album = ((await (await post('/photos/albums', { name: `One ${engine}` })).json()) as { data: { id: string } }).data.id
    expect((await post(`/photos/albums/${album}/items`, { file_ids: [id] })).ok).toBe(true)
    const page = await open(engine, 1280, `/photos/albums/${album}`)
    await openViewer(page)
    await press(engine, page.locator('.lb-top').getByRole('button', { name: t('photos.trash') }))
    await page.locator('.lightbox').waitFor({ state: 'detached' })
    await page.locator('.photos .bar.sel').waitFor({ state: 'detached' })
  })

  test('PH-5: a Library row is one line', async () => {
    for (const width of [390, 800]) {
      const page = await open(engine, width, '/photos/library')
      await page.locator('.lib-row').first().waitFor()
      for (const row of await page.locator('.lib-row').all()) {
        const [outer] = await boxes(row)
        expect(outer.h).toBeLessThan(60)
        for (const part of await boxes(row.locator(':scope > *'))) expect(part.y >= outer.y && part.y + part.h <= outer.y + outer.h).toBe(true)
        const [arrow] = await boxes(row.locator('.chev'))
        expect(outer.x + outer.w - arrow.x - arrow.w).toBeLessThan(24)
      }
      await shot(page, `library-${width}-${engine}`, SUB)
    }
  })

  // The word may stand out of its box, but none of it is hidden and no two words touch.
  test('PH-22: no word of the phone selection bar is cut', async () => {
    const hidden = await upload(server.url, alice, `hidden-${engine}.jpg`, withExifDate(base, '2020:01:01 10:00:00'), 'image/jpeg')
    expect((await post('/photos/hidden', { file_ids: [hidden] })).ok).toBe(true)
    for (const width of [360, 390]) {
      for (const path of [`/photos/albums/${albumId}`, '/photos/library/favorites', '/photos/library/hidden']) {
        const page = await open(engine, width, path)
        await selectFirst(engine, page)
        const labels = page.locator('.photos-acts .abtn span')
        const cut = await labels.evaluateAll((spans) => spans.filter((e) => getComputedStyle(e).overflowX !== 'visible' && e.scrollWidth > e.clientWidth).map((e) => e.textContent))
        const words = await labels.evaluateAll((spans) =>
          spans.flatMap((e) => {
            const range = document.createRange()
            range.selectNodeContents(e)
            return [...range.getClientRects()].map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height }))
          }),
        )
        expect({ width, path, cut, over: overlapping(words), out: insideWidth(words, width) }).toEqual({ width, path, cut: [], over: [], out: [] })
      }
    }
  }, 60_000)

  test('PH-6: the labels of the phone selection actions do not overlap', async () => {
    for (const path of [`/photos/albums/${albumId}`, '/photos/library/favorites']) {
      const page = await open(engine, 390, path)
      await selectFirst(engine, page)
      const labels = await boxes(page.locator('.photos-acts .abtn span'))
      expect(labels.length).toBeGreaterThanOrEqual(5)
      expect(overlapping(labels)).toEqual([])
      expect(insideWidth(labels, 390)).toEqual([])
      await shot(page, `actions-${path.includes('albums') ? 'album' : 'favorites'}-${engine}`, SUB)
    }
  })

  test('PH-7: the toolbar is inside a tablet window', async () => {
    for (const width of [800, 1280, 1680]) {
      const page = await open(engine, width, '/photos')
      await page.locator('.ph img.in').first().waitFor()
      expect(insideWidth(await boxes(page.locator('.photos .bar > *')), width)).toEqual([])
      expect((await boxes(page.locator('.photos .bar h1')))[0].h).toBeLessThan(30)
      await shot(page, `timeline-${width}-${engine}`, SUB)
    }
  })

  test('DR-4: the offline strip is one line', async () => {
    const page = await open(engine, 1280, '/photos')
    await page.locator('.ph img.in').first().waitFor()
    await page.context().setOffline(true)
    const strip = page.locator('.strip.offline')
    await strip.waitFor()
    expect((await boxes(strip))[0].h).toBeLessThan(40)
  })

  test('PV-2: a tap on the middle of Play plays a public video on a phone', async () => {
    const page = await open(engine, 390, `/s/${shareToken}`)
    await page.waitForFunction(() => (document.querySelector('video')?.readyState ?? 0) >= 1)
    const play = page.locator('.pl-mid .big:visible')
    const [box] = await boxes(play)
    const [x, y] = [box.x + box.w / 2, box.y + box.h / 2]
    expect(await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.closest('button')?.className, [x, y])).toBe('big')
    await shot(page, `public-video-${engine}`, SUB)
    await press(engine, play)
    await page.waitForFunction(() => document.querySelector('video')?.paused === false)
  })

  test('PV-5: on a short phone the cover, the title and the buttons do not lie on each other', async () => {
    for (const [path, name] of [[`/files?preview=${song.id}`, 'audio'], [`/s/${song.token}`, 'audio-public']] as const) {
      const page = await open(engine, 390, path)
      await page.setViewportSize({ width: 390, height: 667 })
      await page.locator('.pl-audio h2').waitFor()
      await page.waitForTimeout(500)
      const parts = await boxes(page.locator('.pl-audio > *'))
      expect(parts.length).toBeGreaterThanOrEqual(5) // cover, title, artist, album, buttons
      expect(overlapping(parts)).toEqual([])
      expect(insideWidth(parts, 390)).toEqual([])
      await shot(page, `${name}-phone-${engine}`, SUB)
    }
  })

  test('PV-4: the strip opens with the open picture in the middle, or at its end', async () => {
    for (const width of [390, 1280]) {
      const page = await open(engine, width, `/files/${trip}?preview=${tenth}`)
      const current = page.locator('.pv-strip [aria-current=true]')
      await current.waitFor()
      await page.waitForTimeout(600)
      const off = await current.evaluate((e) => {
        const row = e.closest('.pv-strip')!
        const [a, b] = [e.getBoundingClientRect(), row.getBoundingClientRect()]
        const atEnd = row.scrollLeft >= row.scrollWidth - row.clientWidth - 1
        return { inside: a.left >= b.left && a.right <= b.right, centred: atEnd || Math.abs(a.left + a.width / 2 - (b.left + b.width / 2)) < 2 }
      })
      expect(off).toEqual({ inside: true, centred: true })
      await shot(page, `strip-${width}-${engine}`, SUB)
    }
  })
})
