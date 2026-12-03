import { describe, expect, it } from 'vitest'
import type { TranscodeStatus } from '../api/media'
import { canStart, isActive, progressPercent } from './convert'

const status = (state: TranscodeStatus['state'], progress: number | null = null): TranscodeStatus => ({ state, progress, code: null, message: '' })

describe('conversion state', () => {
  it('offers the button only before a job or after a failure', () => {
    expect(canStart(status('idle'))).toBe(true)
    expect(canStart(status('failed'))).toBe(true)
    for (const state of ['unavailable', 'queued', 'running', 'ready'] as const) expect(canStart(status(state))).toBe(false)
    expect(canStart(null)).toBe(false)
  })
  it('keeps asking only while queued or running', () => {
    expect(isActive(status('queued'))).toBe(true)
    expect(isActive(status('running', 0.2))).toBe(true)
    expect(isActive(status('ready'))).toBe(false)
    expect(isActive(null)).toBe(false)
  })
  it('turns progress into a clamped whole percent, or null when unknown', () => {
    expect(progressPercent(status('running', 0.456))).toBe(46)
    expect(progressPercent(status('running', 1.4))).toBe(100)
    expect(progressPercent(status('running'))).toBeNull()
    expect(progressPercent(status('queued', 0.5))).toBeNull()
  })
})
