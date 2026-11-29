// Sample photo library for the Photos-mode browser tests (R-077): real JPEGs with EXIF dates, uploaded over the API.
import type { Browser } from 'playwright-core'

export interface Account {
  email: string
  token: string
}

const SIZES: [number, number][] = [[480, 320], [320, 480], [480, 270], [360, 360], [540, 360], [270, 480]]

/** Distinct JPEGs (sizes x hues) drawn and encoded by Chromium itself, so no image tool is needed. */
export async function baseJpegs(browser: Browser): Promise<Buffer[]> {
  const page = await browser.newPage()
  const out: string[] = await page.evaluate(
    async ({ sizes }) => {
      const result: string[] = []
      for (const [index, [w, h]] of sizes.entries()) {
        for (const hue of [index * 40, index * 40 + 180]) {
          const canvas = document.createElement('canvas')
          canvas.width = w
          canvas.height = h
          const ctx = canvas.getContext('2d')!
          const g = ctx.createLinearGradient(0, 0, w, h)
          g.addColorStop(0, `hsl(${hue} 70% 60%)`)
          g.addColorStop(1, `hsl(${hue + 60} 70% 35%)`)
          ctx.fillStyle = g
          ctx.fillRect(0, 0, w, h)
          const blob: Blob = await new Promise((done) => canvas.toBlob((b) => done(b!), 'image/jpeg', 0.6))
          const bytes = new Uint8Array(await blob.arrayBuffer())
          let bin = ''
          for (const b of bytes) bin += String.fromCharCode(b)
          result.push(btoa(bin))
        }
      }
      return result
    },
    { sizes: SIZES },
  )
  await page.close()
  return out.map((b64) => Buffer.from(b64, 'base64'))
}

/** The JPEG with an EXIF DateTimeOriginal ("YYYY:MM:DD HH:MM:SS") inserted after SOI. */
export function withExifDate(jpeg: Buffer, date: string): Buffer {
  const tiff = Buffer.concat([
    Buffer.from('MM\0*\0\0\0\x08', 'latin1'),
    Buffer.from([0, 1, 0x87, 0x69, 0, 4, 0, 0, 0, 1, 0, 0, 0, 0x1a, 0, 0, 0, 0]),
    Buffer.from([0, 1, 0x90, 0x03, 0, 2, 0, 0, 0, 20, 0, 0, 0, 0x2c, 0, 0, 0, 0]),
    Buffer.from(date + '\0', 'latin1'),
  ])
  const app1 = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff])
  const head = Buffer.alloc(4)
  head.set([0xff, 0xe1])
  head.writeUInt16BE(app1.length + 2, 2)
  return Buffer.concat([jpeg.subarray(0, 2), head, app1, jpeg.subarray(2)])
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Deterministic dates: about 400 event days over 2019-2025, newest `index` last. */
export function exifDate(index: number): string {
  const day = ((index * 2654435761) >>> 0) % 400
  const t = new Date(Date.UTC(2019, 0, 1) + day * 6.2 * 86400_000 + (index % 20) * 600_000)
  return `${t.getUTCFullYear()}:${pad(t.getUTCMonth() + 1)}:${pad(t.getUTCDate())} ${pad(8 + (index % 12))}:${pad(index % 60)}:00`
}

export async function api(url: string, path: string, init: RequestInit & { token?: string } = {}): Promise<Response> {
  const { token, ...rest } = init
  return fetch(`${url}/api/v1${path}`, { ...rest, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(rest.headers ?? {}) } })
}

export async function register(url: string, name: string, password: string): Promise<Account> {
  const email = `${name}@example.test`
  const r = await api(url, '/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: name, email, password }),
  })
  if (r.status !== 201) throw new Error(`register ${name}: ${r.status} ${await r.text()}`)
  return { email, token: ((await r.json()) as { data: { token: string } }).data.token }
}

export async function folder(url: string, who: Account, name: string, parent: string | null = null): Promise<string> {
  const r = await api(url, '/folders', {
    method: 'POST',
    token: who.token,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, parent_id: parent }),
  })
  if (r.status !== 201) throw new Error(`folder ${name}: ${r.status}`)
  return ((await r.json()) as { data: { id: string } }).data.id
}

export async function upload(url: string, who: Account, name: string, bytes: Buffer, type: string, parent: string | null = null): Promise<string> {
  const form = new FormData()
  if (parent) form.set('parent_id', parent)
  form.set('file', new File([new Uint8Array(bytes)], name, { type }))
  const r = await api(url, '/files/upload', { method: 'POST', token: who.token, body: form })
  if (r.status !== 201) throw new Error(`upload ${name}: ${r.status} ${await r.text()}`)
  return ((await r.json()) as { data: { id: string } }).data.id
}

/** Uploads `count` photos named IMG_0000.jpg.. spread over the given folders, 8 at a time. */
export async function uploadLibrary(url: string, who: Account, bases: Buffer[], count: number, folders: (string | null)[]): Promise<void> {
  let next = 0
  const worker = async () => {
    for (let i = next++; i < count; i = next++) {
      await upload(url, who, `IMG_${String(i).padStart(4, '0')}.jpg`, withExifDate(bases[i % bases.length], exifDate(i)), 'image/jpeg', folders[i % folders.length])
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker))
}
