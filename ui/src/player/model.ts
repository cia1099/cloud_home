/** Pure player logic (design/player-spec.md): time formatting, shortcuts, speeds, tap gestures, resume rules, subtitle choice. */

export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const

/** The next slower (-1) or faster (+1) entry of `SPEEDS`; stays at the ends. */
export function stepSpeed(current: number, direction: 1 | -1): number {
  const index = SPEEDS.findIndex((s) => s >= current)
  const at = index < 0 ? SPEEDS.length - 1 : index
  const target = direction === 1 ? (SPEEDS[at] > current ? at : at + 1) : at - 1
  return SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, target))]
}

/** "1:23", "1:02:03"; unknown or negative values read as 0:00. */
export function formatClock(seconds: number): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

/** Keeps a target time inside the media; with an unknown duration only the lower bound applies. */
export function clampTime(time: number, duration: number): number {
  const upper = Number.isFinite(duration) && duration > 0 ? duration : Infinity
  return Math.max(0, Math.min(upper, time))
}

export type Command =
  | { type: 'toggle' }
  | { type: 'seek'; by: number }
  | { type: 'seekTo'; fraction: number }
  | { type: 'start' }
  | { type: 'end' }
  | { type: 'volume'; by: number }
  | { type: 'mute' }
  | { type: 'fullscreen' }
  | { type: 'speed'; direction: 1 | -1 }
  | { type: 'subtitles' }
  | { type: 'pip' }
  | { type: 'file'; direction: 1 | -1 }
  | { type: 'help' }

export interface KeyInput {
  key: string
  ctrlKey: boolean
  altKey: boolean
  metaKey: boolean
}

/** Maps a key press to a player command (section 4 of the spec); null for keys the player ignores. */
export function commandForKey(event: KeyInput): Command | null {
  if (event.ctrlKey || event.altKey || event.metaKey) return null
  const { key } = event
  if (key.length === 1 && key >= '0' && key <= '9') return { type: 'seekTo', fraction: Number(key) / 10 }
  switch (key) {
    case ' ':
    case 'k':
    case 'K':
      return { type: 'toggle' }
    case 'j':
    case 'J':
      return { type: 'seek', by: -10 }
    case 'l':
    case 'L':
      return { type: 'seek', by: 10 }
    case 'ArrowLeft':
      return { type: 'seek', by: -5 }
    case 'ArrowRight':
      return { type: 'seek', by: 5 }
    case 'ArrowUp':
      return { type: 'volume', by: 5 }
    case 'ArrowDown':
      return { type: 'volume', by: -5 }
    case 'Home':
      return { type: 'start' }
    case 'End':
      return { type: 'end' }
    case 'm':
    case 'M':
      return { type: 'mute' }
    case 'f':
    case 'F':
      return { type: 'fullscreen' }
    case '<':
      return { type: 'speed', direction: -1 }
    case '>':
      return { type: 'speed', direction: 1 }
    case 'c':
    case 'C':
      return { type: 'subtitles' }
    case 'p':
    case 'P':
      return { type: 'pip' }
    case 'n':
    case 'N':
      return { type: 'file', direction: 1 }
    case 'b':
    case 'B':
      return { type: 'file', direction: -1 }
    case '?':
      return { type: 'help' }
    default:
      return null
  }
}

export type TapZone = 'left' | 'center' | 'right'

/** Left 34 % and right 34 % seek, the middle 32 % toggles playback (section 8). */
export function tapZone(x: number, width: number): TapZone {
  if (width <= 0) return 'center'
  const fraction = x / width
  return fraction < 0.34 ? 'left' : fraction > 0.66 ? 'right' : 'center'
}

export const TAP_WINDOW_MS = 400
/** Double-tap seeking is off for very short media. */
export const MIN_TAP_SEEK_DURATION = 20

export interface TapRun {
  zone: TapZone
  count: number
  at: number
}

/** Folds a tap into the run of taps on the same zone within 400 ms of the last one. */
export function registerTap(previous: TapRun | null, zone: TapZone, now: number): TapRun {
  const chained = previous !== null && previous.zone === zone && now - previous.at <= TAP_WINDOW_MS
  return { zone, count: chained ? previous.count + 1 : 1, at: now }
}

/** Seconds a run of taps has skipped: the second tap is the first 10 s, each further tap adds 10 s. */
export function tapSeekTotal(run: TapRun): number {
  return Math.max(0, run.count - 1) * 10
}

/* ---- resume position (section 7) ---- */

export const RESUME_MIN = 5
export const RESUME_END_MARGIN = 10
export const RESUME_MAX_ENTRIES = 500
/** Songs shorter than this never resume. */
export const AUDIO_RESUME_MIN_DURATION = 600

export interface ResumeEntry {
  /** Position in seconds. */
  t: number
  /** Duration in seconds. */
  d: number
  /** Last update, epoch milliseconds. */
  u: number
}

/** Whether to seek to `entry.t` on open. */
export function shouldResume(entry: ResumeEntry, kind: 'audio' | 'video'): boolean {
  if (kind === 'audio' && entry.d < AUDIO_RESUME_MIN_DURATION) return false
  return entry.t >= RESUME_MIN && entry.t <= entry.d - RESUME_END_MARGIN
}

/** Within 10 s of the end counts as finished: the stored position is cleared. */
export function isFinished(time: number, duration: number): boolean {
  return duration > 0 && time >= duration - RESUME_END_MARGIN
}

export function parseResume(raw: string | null): ResumeEntry | null {
  if (raw === null) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (typeof value !== 'object' || value === null) return null
    const { t, d, u } = value as Record<string, unknown>
    return typeof t === 'number' && typeof d === 'number' && typeof u === 'number' && Number.isFinite(t + d + u) ? { t, d, u } : null
  } catch {
    return null
  }
}

/** Keys to delete so that at most `limit` entries remain, oldest first. */
export function staleKeys(entries: readonly { key: string; u: number }[], limit: number): string[] {
  if (entries.length <= limit) return []
  return [...entries]
    .sort((a, b) => a.u - b.u)
    .slice(0, entries.length - limit)
    .map((entry) => entry.key)
}

/* ---- subtitles (section 6) ---- */

export interface SubtitleTrack {
  id: string
  name: string
  lang: string | null
  format: string
}

const primary = (tag: string) => tag.toLowerCase().split('-')[0]

/** A track label in the track's own language ("English", "简体中文"); the file name when there is no language tag. */
export function trackLabel(track: SubtitleTrack): string {
  if (track.lang === null) return track.name
  try {
    const own = new Intl.DisplayNames([track.lang], { type: 'language' }).of(track.lang)
    if (own) return own
  } catch {
    // Not a valid BCP 47 tag: show the file name.
  }
  return track.name
}

/** The track for a language tag: exact match first, then the same primary subtag (zh-CN for zh-Hans). */
export function trackForLanguage(tracks: readonly SubtitleTrack[], tag: string): SubtitleTrack | null {
  const lower = tag.toLowerCase()
  const exact = tracks.find((t) => t.lang?.toLowerCase() === lower)
  if (exact) return exact
  return tracks.find((t) => t.lang !== null && primary(t.lang) === primary(lower)) ?? null
}

/** The track "on" starts with: the remembered language only; never on for a file with an empty setting. */
export function initialTrack(tracks: readonly SubtitleTrack[], stored: string | null): SubtitleTrack | null {
  return stored === null || stored === 'off' ? null : trackForLanguage(tracks, stored)
}

/** The track the C key turns on: the last used language, else the interface language, else the first one. */
export function keyboardTrack(tracks: readonly SubtitleTrack[], stored: string | null, uiLocale: string): SubtitleTrack | null {
  const remembered = stored !== null && stored !== 'off' ? trackForLanguage(tracks, stored) : null
  return remembered ?? trackForLanguage(tracks, uiLocale) ?? tracks[0] ?? null
}

/** Cue text without WebVTT tags, as plain text lines (cues are drawn as text, never as markup). */
export function cueText(raw: string): string {
  return raw.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
}

/* ---- misc ---- */

/** The upper-case extension of a file name for the "cannot be played" text; "" when there is none. */
export function formatLabel(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toUpperCase() : ''
}

/** The file name without its extension (a title for Media Session and the audio stage). */
export function baseName(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(0, dot) : name
}

/** The MIME type a browser can be asked about; generic types say nothing about playability. */
export function probeMime(mime: string | null): string | null {
  if (mime === null || mime === '' || mime === 'application/octet-stream') return null
  return mime
}
