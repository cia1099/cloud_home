import type { DeviceSession } from '../api/devices'

/** A session seen this recently counts as in use right now. */
export const ACTIVE_NOW_MS = 5 * 60 * 1000

export const isActiveNow = (session: DeviceSession, now: number): boolean => session.is_current || now - Date.parse(session.last_seen_at) < ACTIVE_NOW_MS

/** The server sends the most recent first; this device always leads and the others keep that order. */
export const currentFirst = (sessions: DeviceSession[]): DeviceSession[] => [...sessions.filter((s) => s.is_current), ...sessions.filter((s) => !s.is_current)]

const STEPS: { unit: Intl.RelativeTimeFormatUnit; ms: number }[] = [
  { unit: 'day', ms: 86_400_000 },
  { unit: 'hour', ms: 3_600_000 },
  { unit: 'minute', ms: 60_000 },
]

/** "2 hours ago" in the locale's own words; under a minute reads as "now". */
export function relativeTime(tag: string, iso: string, now: number): string {
  const format = new Intl.RelativeTimeFormat(tag, { numeric: 'auto' })
  const ago = now - Date.parse(iso)
  for (const { unit, ms } of STEPS) if (ago >= ms) return format.format(-Math.floor(ago / ms), unit)
  return format.format(0, 'second')
}
