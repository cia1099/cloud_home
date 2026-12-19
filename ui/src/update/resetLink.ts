/** Whole minutes, or whole hours when they divide evenly, until `expiresAt` (never below one minute). */
export function lifetime(expiresAt: string, now: number): { value: number; unit: 'minute' | 'hour' } {
  const minutes = Math.max(1, Math.round((Date.parse(expiresAt) - now) / 60_000))
  return minutes >= 60 && minutes % 60 === 0 ? { value: minutes / 60, unit: 'hour' } : { value: minutes, unit: 'minute' }
}
