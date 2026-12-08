import { describe, expect, it } from 'vitest'
import type { DeviceSession } from '../api/devices'
import { currentFirst, isActiveNow, relativeTime } from './devices'

const NOW = Date.parse('2026-12-08T12:00:00Z')
const session = (over: Partial<DeviceSession>): DeviceSession => ({
  id: 'a',
  device_label: 'Safari on macOS',
  device_kind: 'computer',
  ip: '192.0.2.1',
  auth_method: 'password',
  created_at: '2026-12-01T00:00:00Z',
  last_seen_at: '2026-12-08T11:59:00Z',
  is_current: false,
  is_new: false,
  ...over,
})

describe('devices', () => {
  it('puts this device first and keeps the order of the rest', () => {
    const list = [session({ id: 'x' }), session({ id: 'me', is_current: true }), session({ id: 'y' })]
    expect(currentFirst(list).map((s) => s.id)).toEqual(['me', 'x', 'y'])
  })
  it('counts the current device and recent activity as active now', () => {
    expect(isActiveNow(session({ is_current: true, last_seen_at: '2026-01-01T00:00:00Z' }), NOW)).toBe(true)
    expect(isActiveNow(session({ last_seen_at: '2026-12-08T11:58:00Z' }), NOW)).toBe(true)
    expect(isActiveNow(session({ last_seen_at: '2026-12-08T10:00:00Z' }), NOW)).toBe(false)
  })
  it('says how long ago in the chosen language', () => {
    expect(relativeTime('en', '2026-12-08T10:00:00Z', NOW)).toBe('2 hours ago')
    expect(relativeTime('en', '2026-12-06T12:00:00Z', NOW)).toBe('2 days ago')
    expect(relativeTime('en', '2026-12-08T11:57:00Z', NOW)).toBe('3 minutes ago')
    expect(relativeTime('zh-Hans-CN', '2026-12-08T10:00:00Z', NOW)).toBe('2小时前')
    expect(relativeTime('en', '2026-12-08T11:59:40Z', NOW)).toBe('now')
  })
})
