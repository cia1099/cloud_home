import type { TranscodeStatus } from '../api/media'

/** How often a running conversion is asked for its progress. */
export const POLL_MS = 1500

/** A job is waiting for a slot or running: show progress and keep asking. */
export const isActive = (status: TranscodeStatus | null): boolean => status?.state === 'queued' || status?.state === 'running'

/** The button is offered when nothing has been started yet, or the last try failed. */
export const canStart = (status: TranscodeStatus | null): boolean => status?.state === 'idle' || status?.state === 'failed'

/** Whole percent while running with a known length; null means "indeterminate". */
export function progressPercent(status: TranscodeStatus | null): number | null {
  if (status?.state !== 'running' || status.progress === null) return null
  return Math.round(Math.min(1, Math.max(0, status.progress)) * 100)
}
