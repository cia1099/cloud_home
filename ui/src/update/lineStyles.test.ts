import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const appCss = read('../styles/app.css')
const chatCss = read('../chat/chat.css')
const updateCss = read('./update.css')

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0)
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05)
}
/** The value of `--name` inside the first rule whose selector line is `selector`. */
const token = (selector: string, name: string) => {
  const block = appCss.slice(appCss.indexOf(`${selector} {`))
  const match = new RegExp(`${name}: (#[0-9a-f]{6})`).exec(block.slice(0, block.indexOf('\n}')))
  if (!match?.[1]) throw new Error(`${name} missing in ${selector}`)
  return match[1]
}

describe('LINE screens styling (R-068), checked without a browser', () => {
  it('the meter reserve marker does not share a class with the file-tile selection checkbox', () => {
    expect(updateCss).toContain('.au-meter .au-reserve {')
    expect(updateCss).not.toMatch(/\.au-meter \.tick/)
  })

  it.each([
    [':root', ['ok', 'warn', 'err']],
    ['[data-theme=dark]', ['ok', 'warn', 'err']],
  ] as const)('%s: meter fill reads 3:1 against the track, and the track edge against the card', (selector, levels) => {
    const track = token(selector, '--meter-track')
    for (const level of levels) expect(contrast(token(selector, `--${level}`), track)).toBeGreaterThanOrEqual(3)
    expect(contrast(token(selector, '--meter-edge'), token(selector, '--surface'))).toBeGreaterThanOrEqual(3)
  })

  it('the phone sheet insets its pair content by at least 16px and codes never wrap', () => {
    const inset = /\.dialog\.sheet > \.au-pair-body \{ padding-inline: (\d+)px; \}/.exec(appCss)
    expect(Number(inset?.[1])).toBeGreaterThanOrEqual(16)
    expect(chatCss).toMatch(/\.chat-kv \.v\.mono \{[^}]*white-space: nowrap/)
    expect(chatCss).toMatch(/\.chat-kv \.k \{[^}]*white-space: nowrap/)
  })
})
