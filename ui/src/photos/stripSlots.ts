// The slots of the lightbox's strip (design/photos-spec.md 8.1): one per photo of the view, known from the counts
// before the photos are loaded, so the strip has its full length at once and never walks the library to find a slot.
import type { Photo, TimelineDay } from '../api/photos'

/** Names a slot so that it can be found again after photos arrived or left. */
export interface Mark {
  key: string
  offset: number
  id: string | null
}

export interface Slots {
  total: number
  /** The photo in a slot; null while it is not loaded. */
  at: (slot: number) => Photo | null
  /** The slot of a loaded photo; -1 when it is not one of these. */
  indexOf: (photo: Photo) => number
  mark: (slot: number) => Mark
  /** Where a marked slot is now: the photo itself, else the one that took its place; -1 when its bucket is gone. */
  find: (mark: Mark) => number
  /** The buckets (days, place sections) to load for the slots [from, to), with the emptied ones next to them. */
  buckets: (from: number, to: number) => string[]
}

/**
 * Slots over a stream: the buckets in display order. A loaded bucket counts the photos it holds (a trashed one
 * closes its slot at once), any other the number the timeline announced.
 */
export function bucketSlots(days: readonly TimelineDay[], byDay: ReadonlyMap<string, readonly Photo[]>, bucketOf: (photo: Photo) => string): Slots {
  const starts = [0]
  const position = new Map<string, number>()
  days.forEach((day, i) => {
    position.set(day.date, i)
    starts.push(starts[i] + (byDay.get(day.date)?.length ?? day.count))
  })
  const total = starts[days.length]

  /** The bucket a slot is in: the last one that starts at or before it (empty buckets start where the next one does). */
  const bucketAt = (slot: number) => {
    let low = 0
    let high = days.length - 1
    while (low < high) {
      const mid = (low + high + 1) >> 1
      if (starts[mid] <= slot) low = mid
      else high = mid - 1
    }
    return low
  }
  const slotIn = (key: string, id: string) => {
    const bucket = position.get(key)
    const at = byDay.get(key)?.findIndex((p) => p.id === id) ?? -1
    return bucket === undefined || at < 0 ? -1 : starts[bucket] + at
  }

  return {
    total,
    at: (slot) => {
      if (slot < 0 || slot >= total) return null
      const bucket = bucketAt(slot)
      return byDay.get(days[bucket].date)?.[slot - starts[bucket]] ?? null
    },
    indexOf: (photo) => slotIn(bucketOf(photo), photo.id),
    mark: (slot) => {
      const bucket = bucketAt(slot)
      const key = days[bucket]?.date ?? ''
      const offset = slot - starts[bucket]
      return { key, offset, id: byDay.get(key)?.[offset]?.id ?? null }
    },
    find: ({ key, offset, id }) => {
      const found = id === null ? -1 : slotIn(key, id)
      if (found >= 0) return found
      const bucket = position.get(key)
      if (bucket === undefined) return -1
      return starts[bucket] + Math.min(offset, Math.max(0, starts[bucket + 1] - starts[bucket] - 1))
    },
    buckets: (from, to) => {
      if (days.length === 0) return []
      let first = total > 0 ? bucketAt(from) : 0
      let last = total > 0 ? bucketAt(Math.max(from, to - 1)) : days.length - 1
      // An emptied bucket beside the range may hold a photo again (Undo): it is asked for too, or its slot never returns.
      const empty = (i: number) => starts[i] === starts[i + 1]
      while (first > 0 && empty(first - 1)) first -= 1
      while (last < days.length - 1 && empty(last + 1)) last += 1
      return days.slice(first, last + 1).map((d) => d.date)
    },
  }
}

/** Slots over a list that names its photos and their days (the photos of the map's grid). */
export function listSlots(list: readonly { id: string; day: string }[], loaded: ReadonlyMap<string, Photo>): Slots {
  const position = new Map(list.map((entry, i) => [entry.id, i]))
  return {
    total: list.length,
    at: (slot) => loaded.get(list[slot]?.id ?? '') ?? null,
    indexOf: (photo) => position.get(photo.id) ?? -1,
    mark: (slot) => ({ key: list[slot]?.day ?? '', offset: slot, id: list[slot]?.id ?? null }),
    find: ({ id, offset }) => position.get(id ?? '') ?? Math.min(offset, list.length - 1),
    buckets: (from, to) => [...new Set(list.slice(from, to).map((entry) => entry.day))],
  }
}

/** The most slots that are ever in the page. */
export const MAX_SLOTS = 75

/**
 * The slots to put in the page: those in view and one strip width on each side. `left` is the scroll position
 * measured from the first slot, `pitch` the distance from one slot to the next. One less than the most, so that the
 * open photo can always be there too.
 */
export function slotWindow(left: number, width: number, pitch: number, total: number): [number, number] {
  let from = Math.max(0, Math.floor((left - width) / pitch))
  let to = Math.min(total, Math.ceil((left + 2 * width) / pitch))
  if (to - from > MAX_SLOTS - 1) {
    from = Math.max(0, Math.floor((left + width / 2) / pitch) - (MAX_SLOTS - 1) / 2)
    to = Math.min(total, from + MAX_SLOTS - 1)
  }
  return [from, Math.max(from, to)]
}
