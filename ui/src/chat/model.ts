import { encode } from 'uqr'
import type { ChatApp } from '../api/chat'

/** `K7QX92MD` -> `K7QX-92MD`, easier to read aloud and to compare. */
export function groupCode(code: string, separator = '-'): string {
  return code.length > 4 ? `${code.slice(0, 4)}${separator}${code.slice(4)}` : code
}

/** The app's own name, for `{app}` in the messages (a product name, never translated). */
export const appName = (app: ChatApp): string => (app === 'line' ? 'LINE' : 'Telegram')

/** The message a person sends the bot when the QR cannot be scanned. */
export const startMessage = (code: string): string => `/start ${code}`

/** `m:ss` for the "Valid for" countdown; never negative. */
export function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const seconds = total % 60
  return `${Math.floor(total / 60)}:${String(seconds).padStart(2, '0')}`
}

/** SVG path (one unit per module) of the QR code for `text`; the quiet zone is added by the caller. */
export function qrPath(text: string): { size: number; d: string } {
  const rows = encode(text, { ecc: 'M', border: 0 }).data
  let d = ''
  rows.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      if (!row[x]) {
        x += 1
        continue
      }
      const start = x
      while (x < row.length && row[x]) x += 1
      d += `M${start} ${y}h${x - start}v1h${start - x}z`
    }
  })
  return { size: rows.length, d }
}
