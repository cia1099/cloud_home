import { describe, expect, it } from 'vitest'
import { formatRemaining, groupCode, qrPath, startMessage } from './model'

describe('chat model', () => {
  it('groups and prefixes the code', () => {
    expect(groupCode('K7QX92MD')).toBe('K7QX-92MD')
    expect(groupCode('AB')).toBe('AB')
    expect(startMessage('K7QX92MD')).toBe('/start K7QX92MD')
  })

  it('formats the countdown and clamps at zero', () => {
    expect(formatRemaining(9 * 60_000 + 41_000)).toBe('9:41')
    expect(formatRemaining(500)).toBe('0:01')
    expect(formatRemaining(-5)).toBe('0:00')
  })

  it('renders the deep link as a square module path with no network', () => {
    const { size, d } = qrPath('https://t.me/example_bot?start=K7QX92MD')
    expect(size).toBeGreaterThanOrEqual(21)
    expect(d.startsWith('M0 0h7')).toBe(true)
  })
})
