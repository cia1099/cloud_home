import { describe, expect, it } from 'vitest'
import { cleanApprovalCode, outcomeOf, remainingShare } from './approval'

describe('approval', () => {
  it('keeps waiting only while pending', () => {
    expect(outcomeOf('pending')).toBe('wait')
    expect(outcomeOf('code_required')).toBe('code')
    expect(outcomeOf('declined')).toBe('declined')
    expect(outcomeOf('expired')).toBe('expired')
    expect(outcomeOf('cancelled')).toBe('cancelled')
  })
  it('keeps only the four digits of the code', () => {
    expect(cleanApprovalCode(' 4 8-2 1 9')).toBe('4821')
    expect(cleanApprovalCode('ab')).toBe('')
  })
  it('measures the ring between 0 and 1', () => {
    expect(remainingShare(0, 0, 100)).toBe(1)
    expect(remainingShare(25, 0, 100)).toBe(0.75)
    expect(remainingShare(200, 0, 100)).toBe(0)
    expect(remainingShare(-5, 0, 100)).toBe(1)
    expect(remainingShare(0, 0, 0)).toBe(0)
  })
})
