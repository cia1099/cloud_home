// Special sample files for the photo-collections browser tests (R-078): EXIF make/model/GPS, a screenshot,
// a panorama, an animated GIF, a 10 MB photo. Drawn by Chromium or built byte by byte, no image tool needed.
import type { Browser } from 'playwright-core'
import { api, type Account } from './photos_data'

type Entry = [tag: number, type: number, count: number, value: Buffer]

const be32 = (n: number) => {
  const b = Buffer.alloc(4)
  b.writeUInt32BE(n)
  return b
}
const ascii = (s: string): [number, Buffer] => [s.length + 1, Buffer.from(s + '\0', 'latin1')]

/** A latitude or longitude as three EXIF rationals (degrees, minutes, seconds x 10000). */
function dms(x: number): Buffer {
  const abs = Math.abs(x)
  const d = Math.floor(abs)
  const m = Math.floor((abs - d) * 60)
  const s = Math.round(((abs - d) * 60 - m) * 60 * 10000)
  return Buffer.concat([be32(d), be32(1), be32(m), be32(1), be32(s), be32(10000)])
}

/** The JPEG with an EXIF block: Make, Model, DateTimeOriginal and, when given, GPS (big-endian TIFF). */
export function exifJpeg(jpeg: Buffer, o: { make: string; model: string; date: string; gps?: [number, number] }): Buffer {
  const hasGps = o.gps !== undefined
  const ifdSize = (n: number) => 2 + n * 12 + 4
  const ifd0Count = hasGps ? 4 : 3
  const exifOffset = 8 + ifdSize(ifd0Count)
  const gpsOffset = exifOffset + ifdSize(1)
  const dataStart = gpsOffset + (hasGps ? ifdSize(4) : 0)
  const data: Buffer[] = []
  let dataLength = 0
  const ifd = (entries: Entry[]): Buffer => {
    const parts = [Buffer.from([entries.length >> 8, entries.length & 255])]
    for (const [tag, type, count, value] of entries) {
      const head = Buffer.alloc(8)
      head.writeUInt16BE(tag, 0)
      head.writeUInt16BE(type, 2)
      head.writeUInt32BE(count, 4)
      parts.push(head)
      if (value.length <= 4) parts.push(Buffer.concat([value, Buffer.alloc(4 - value.length)]))
      else {
        parts.push(be32(dataStart + dataLength))
        const padded = value.length % 2 ? Buffer.concat([value, Buffer.alloc(1)]) : value
        data.push(padded)
        dataLength += padded.length
      }
    }
    parts.push(be32(0))
    return Buffer.concat(parts)
  }
  const [mc, mv] = ascii(o.make)
  const [oc, ov] = ascii(o.model)
  const [dc, dv] = ascii(o.date)
  const ifd0: Entry[] = [[0x010f, 2, mc, mv], [0x0110, 2, oc, ov], [0x8769, 4, 1, be32(exifOffset)]]
  if (hasGps) ifd0.push([0x8825, 4, 1, be32(gpsOffset)])
  const parts = [ifd(ifd0), ifd([[0x9003, 2, dc, dv]])]
  if (o.gps) {
    const [lat, lon] = o.gps
    parts.push(ifd([[1, 2, 2, Buffer.from(lat < 0 ? 'S\0' : 'N\0')], [2, 5, 3, dms(lat)], [3, 2, 2, Buffer.from(lon < 0 ? 'W\0' : 'E\0')], [4, 5, 3, dms(lon)]]))
  }
  const tiff = Buffer.concat([Buffer.from('MM\0*\0\0\0\x08', 'latin1'), ...parts, ...data])
  const app1 = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff])
  const head = Buffer.alloc(4)
  head.set([0xff, 0xe1])
  head.writeUInt16BE(app1.length + 2, 2)
  return Buffer.concat([jpeg.subarray(0, 2), head, app1, jpeg.subarray(2)])
}

/** A two-frame 1x1 GIF that loops forever. */
export function animatedGif(): Buffer {
  const frame = [0x21, 0xf9, 4, 0, 10, 0, 0, 0, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 1, 0]
  return Buffer.from([
    ...Buffer.from('GIF89a'), 1, 0, 1, 0, 0x80, 0, 0, 0, 0, 0, 255, 255, 255,
    0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0,
    ...frame, ...frame, 0x3b,
  ])
}

export interface Specials {
  screenshot: Buffer
  panorama: Buffer
  jpeg: Buffer
  large: Buffer
}

/** Images drawn and encoded by Chromium: a 1920x1080 PNG, a 3000x800 JPEG, a plain JPEG and a 10.5 MB JPEG. */
export async function specialImages(browser: Browser): Promise<Specials> {
  const page = await browser.newPage()
  const [screenshot, panorama, jpeg] = await page.evaluate(async () => {
    const draw = async (w: number, h: number, type: string, hue: number) => {
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')!
      const g = ctx.createLinearGradient(0, 0, w, h)
      g.addColorStop(0, `hsl(${hue} 60% 70%)`)
      g.addColorStop(1, `hsl(${hue + 80} 60% 40%)`)
      ctx.fillStyle = g
      ctx.fillRect(0, 0, w, h)
      const blob: Blob = await new Promise((done) => canvas.toBlob((b) => done(b!), type, 0.7))
      const bytes = new Uint8Array(await blob.arrayBuffer())
      let bin = ''
      for (const b of bytes) bin += String.fromCharCode(b)
      return btoa(bin)
    }
    return [await draw(1920, 1080, 'image/png', 200), await draw(3000, 800, 'image/jpeg', 30), await draw(640, 480, 'image/jpeg', 300)]
  })
  await page.close()
  const bytes = (b64: string) => Buffer.from(b64, 'base64')
  const base = bytes(jpeg)
  return { screenshot: bytes(screenshot), panorama: bytes(panorama), jpeg: base, large: Buffer.concat([base, Buffer.alloc(10.5 * 1024 * 1024)]) }
}

/** GET with the account's token; the `data` of the envelope, or the body itself for list responses. */
export async function getData<T>(url: string, who: Account, path: string): Promise<T> {
  const r = await api(url, path, { token: who.token })
  if (r.status !== 200) throw new Error(`GET ${path}: ${r.status} ${await r.text()}`)
  const body = (await r.json()) as { data?: T }
  return 'data' in body ? (body.data as T) : (body as T)
}

export interface PhotoRow {
  id: string
  name: string
  folder_id: string | null
  favorite: boolean
  hidden: boolean
}

/** Every photo the account's Photos list returns for the query (500 per page). */
export async function listPhotos(url: string, who: Account, query = ''): Promise<PhotoRow[]> {
  const out: PhotoRow[] = []
  let cursor: string | null = null
  do {
    const sep = query ? '&' : ''
    const page: { items: PhotoRow[]; next_cursor: string | null } = await getData(url, who, `/photos?${query}${sep}limit=500${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)
    out.push(...page.items)
    cursor = page.next_cursor
  } while (cursor)
  return out
}
