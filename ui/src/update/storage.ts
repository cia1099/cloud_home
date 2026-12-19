import type { AdminAccount } from '../api/admin'

export interface StorageFigures {
  total: number
  free: number
  /** Files in use by every member. */
  files: number
  /** Every member's Trash. */
  trash: number
  /** What the disk holds that Cloud Home does not count: total - free - files - trash, never below zero. */
  other: number
  /** Less than 10 % of the drive is free (the threshold of the Storage page). */
  low: boolean
}

export function storageFigures(accounts: readonly AdminAccount[], total: number, free: number): StorageFigures {
  const files = accounts.reduce((sum, a) => sum + a.bytes_files, 0)
  const trash = accounts.reduce((sum, a) => sum + a.bytes_trash, 0)
  return { total, free, files, trash, other: Math.max(0, total - free - files - trash), low: total > 0 && free / total < 0.1 }
}

/** A share of the whole drive as a bar width: proportional, but a non-empty part never vanishes (at least 0.6 %). */
export function barPercent(bytes: number, total: number): number {
  if (bytes <= 0 || total <= 0) return 0
  return Math.min(100, Math.max(0.6, (bytes / total) * 100))
}

/** "12%" or "<1%" for a tiny share; `percent` is a locale-aware formatter of a fraction. */
export function shareLabel(bytes: number, total: number, percent: (fraction: number) => string): string {
  if (bytes <= 0 || total <= 0) return percent(0)
  const fraction = bytes / total
  return fraction < 0.01 ? `<${percent(0.01)}` : percent(fraction)
}
