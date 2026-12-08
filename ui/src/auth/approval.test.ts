import { describe, expect, it } from 'vitest'
import { outcomeOf, remainingShare } from './approval'

describe('approval', () => {
  it('keeps waiting only while pending', () => {
    expect(outcomeOf('pending')).toBe('wait')
    expect(outcomeOf('approved')).toBe('approved')
    expect(outcomeOf('declined')).toBe('declined')
    expect(outcomeOf('expired')).toBe('expired')
    expect(outcomeOf('cancelled')).toBe('cancelled')
  })
  it('measures the ring between 0 and 1', () => {
    expect(remainingShare(0, 0, 100)).toBe(1)
    expect(remainingShare(25, 0, 100)).toBe(0.75)
    expect(remainingShare(200, 0, 100)).toBe(0)
    expect(remainingShare(-5, 0, 100)).toBe(1)
    expect(remainingShare(0, 0, 0)).toBe(0)
  })
})
