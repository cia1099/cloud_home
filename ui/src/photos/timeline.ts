// Grouping of the photo stream by day, month or year, the chunks it is fetched in, and the labels of the headers.
import type { Photo, TimelineDay } from '../api/photos'
import { aspectOf, type GroupInput, type Zoom } from './layout'

/** `YYYY-MM-DD`, `YYYY-MM` or `YYYY` depending on the zoom level. */
export function groupKey(date: string, zoom: Zoom): string {
  return date.slice(0, zoom === 'days' ? 10 : zoom === 'months' ? 7 : 4)
}

export interface DayGroup {
  key: string
  /** The newest day of the group. */
  date: string
  count: number
  /** Its days, newest first. */
  dates: string[]
}

/** Groups the timeline (newest day first) for a zoom level; days with no photos are skipped. */
export function groupDays(days: readonly TimelineDay[], zoom: Zoom): DayGroup[] {
  const groups: DayGroup[] = []
  for (const day of days) {
    if (day.count <= 0) continue
    const key = groupKey(day.date, zoom)
    const last = groups[groups.length - 1]
    if (last?.key === key) {
      last.count += day.count
      last.dates.push(day.date)
    } else groups.push({ key, date: day.date, count: day.count, dates: [day.date] })
  }
  return groups
}

export interface Chunk {
  /** Stable name of the day range, `newest..oldest`. */
  id: string
  from: string
  to: string
  dates: string[]
}

/** Consecutive days that are fetched with one request (plus its follow-up pages); a single busy day is a chunk of its own. */
export function chunkDays(days: readonly TimelineDay[], maxPhotos: number): Chunk[] {
  const chunks: Chunk[] = []
  let dates: string[] = []
  let count = 0
  const flush = () => {
    if (dates.length > 0) chunks.push({ id: `${dates[0]}..${dates[dates.length - 1]}`, from: dates[dates.length - 1], to: dates[0], dates })
    dates = []
    count = 0
  }
  for (const day of days) {
    if (day.count <= 0) continue
    if (dates.length > 0 && count + day.count > maxPhotos) flush()
    dates.push(day.date)
    count += day.count
  }
  flush()
  return chunks
}

/** A group is laid out from real photos only when all of its days are loaded; otherwise from its count. */
export function groupInputs(groups: readonly DayGroup[], byDay: ReadonlyMap<string, readonly Photo[]>): GroupInput[] {
  return groups.map((group) => {
    const parts = group.dates.map((date) => byDay.get(date))
    const photos = parts.every((part) => part !== undefined)
      ? parts.flatMap((part) => (part ?? []).map((photo) => ({ id: photo.id, aspect: aspectOf(photo.width, photo.height) })))
      : null
    return { key: group.key, date: group.date, count: group.count, photos }
  })
}

/** Photos of the groups whose days are all loaded, in display order. */
export function loadedPhotos(days: readonly TimelineDay[], byDay: ReadonlyMap<string, readonly Photo[]>): Photo[] {
  return days.flatMap((day) => byDay.get(day.date) ?? [])
}

export type Neighbor = { photo: Photo } | { pending: string } | null

/** The photo `delta` (1 next in display order, -1 previous) steps from `photo` in the whole stream: loaded, or the bucket (day or place section) that has to be loaded first, or null at the ends. `date` is the photo's own bucket. */
export function neighborOf(days: readonly TimelineDay[], byDay: ReadonlyMap<string, readonly Photo[]>, photo: Photo, delta: 1 | -1, date: string): Neighbor {
  const own = byDay.get(date)
  const at = own ? own.findIndex((p) => p.id === photo.id) : -1
  const next = own?.[at + delta]
  if (at >= 0 && next) return { photo: next }
  const from = days.findIndex((day) => day.date === date)
  if (from < 0) return null
  for (let k = from + delta; k >= 0 && k < days.length; k += delta) {
    if (days[k].count <= 0) continue
    const part = byDay.get(days[k].date)
    if (!part) return { pending: days[k].date }
    if (part.length > 0) return { photo: part[delta > 0 ? 0 : part.length - 1] }
  }
  return null
}

/** Local calendar day as `YYYY-MM-DD` (what "today" means to the person looking at the screen). */
export function localDateKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

const utcDate = (key: string): Date => {
  const [y, m = 1, d = 1] = key.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

const DAY_MS = 86_400_000

/** Header text of a group (design section 4): Today / Yesterday, a weekday and date, a month, or a year. */
export function groupLabel(key: string, zoom: Zoom, tag: string, today: string): string {
  const date = utcDate(key)
  if (zoom === 'years') return new Intl.DateTimeFormat(tag, { year: 'numeric', timeZone: 'UTC' }).format(date)
  if (zoom === 'months') return new Intl.DateTimeFormat(tag, { year: 'numeric', month: 'long', timeZone: 'UTC' }).format(date)
  const yesterday = new Date(utcDate(today).getTime() - DAY_MS).toISOString().slice(0, 10)
  if (key === today || key === yesterday) {
    const text = new Intl.RelativeTimeFormat(tag, { numeric: 'auto' }).format(key === today ? 0 : -1, 'day')
    return text.charAt(0).toLocaleUpperCase(tag) + text.slice(1)
  }
  const sameYear = key.slice(0, 4) === today.slice(0, 4)
  return new Intl.DateTimeFormat(tag, { weekday: 'short', month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }), timeZone: 'UTC' }).format(date)
}

/** "November 2026": the text of the scrubber bubble and of the toolbar's visible range. */
export function monthYear(date: string, tag: string): string {
  return new Intl.DateTimeFormat(tag, { year: 'numeric', month: 'long', timeZone: 'UTC' }).format(utcDate(date))
}

/** The toolbar's visible range; a manual album has one group keyed "album" (not a date) and shows none. */
export function visibleRangeText(date: string | null, flat: boolean, tag: string): string {
  return date && !flat ? monthYear(date, tag) : ''
}
