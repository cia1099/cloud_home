import { RESUME_MAX_ENTRIES, parseResume, staleKeys, type ResumeEntry } from './model'

const POSITION = 'ch.pos.'
const VOLUME = 'ch.player.volume'
const MUTED = 'ch.player.muted'
const SUBS = 'ch.player.subs'
const AUTOPLAY = 'ch.player.autoplay.'

const userPrefix = (userId: string) => `${POSITION}${userId}.`
const positionKey = (userId: string, fileId: string) => `${userPrefix(userId)}${fileId}`

function keysWithPrefix(prefix: string): string[] {
  const found: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const name = localStorage.key(i)
    if (name?.startsWith(prefix)) found.push(name)
  }
  return found
}

export const loadPosition = (userId: string, fileId: string): ResumeEntry | null => parseResume(localStorage.getItem(positionKey(userId, fileId)))

/** Writes the position and keeps at most 500 entries per account (the oldest go first). */
export function savePosition(userId: string, fileId: string, entry: ResumeEntry): void {
  const key = positionKey(userId, fileId)
  const isNew = localStorage.getItem(key) === null
  try {
    localStorage.setItem(key, JSON.stringify(entry))
  } catch {
    return // Storage full or blocked: resuming is a convenience.
  }
  if (!isNew) return
  const entries = keysWithPrefix(userPrefix(userId)).map((name) => ({ key: name, u: parseResume(localStorage.getItem(name))?.u ?? 0 }))
  for (const stale of staleKeys(entries, RESUME_MAX_ENTRIES)) localStorage.removeItem(stale)
}

export const clearPosition = (userId: string, fileId: string): void => localStorage.removeItem(positionKey(userId, fileId))

/** Per-account isolation: signing out removes that account's positions. */
export function forgetPositions(userId: string): void {
  for (const name of keysWithPrefix(userPrefix(userId))) localStorage.removeItem(name)
}

export function loadVolume(): { volume: number; muted: boolean } {
  const stored = localStorage.getItem(VOLUME)
  const volume = stored === null ? 1 : Number(stored)
  return { volume: volume >= 0 && volume <= 1 ? volume : 1, muted: localStorage.getItem(MUTED) === 'true' }
}

export function saveVolume(volume: number, muted: boolean): void {
  localStorage.setItem(VOLUME, String(volume))
  localStorage.setItem(MUTED, String(muted))
}

/** The remembered subtitle language: a BCP 47 tag, "off", or null when never chosen. */
export const loadSubtitleChoice = (): string | null => localStorage.getItem(SUBS)
export const saveSubtitleChoice = (choice: string): void => localStorage.setItem(SUBS, choice)

/** Autoplay Next defaults to on for audio and off for video. */
export function loadAutoplay(kind: 'audio' | 'video'): boolean {
  const stored = localStorage.getItem(AUTOPLAY + kind)
  return stored === null ? kind === 'audio' : stored === 'true'
}

export const saveAutoplay = (kind: 'audio' | 'video', on: boolean): void => localStorage.setItem(AUTOPLAY + kind, String(on))
