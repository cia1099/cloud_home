import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { dayOf, fetchPhotoRange, fetchTimeline, type Photo, type PhotoFilter, type TimelineDay } from '../api/photos'
import { chunkDays, type Chunk } from './timeline'

/** Photos fetched with one request (a day with more is followed by its further pages). */
const CHUNK_PHOTOS = 400
const CONCURRENT_CHUNKS = 3
const RETRY_MS = 3000

type Timeline = { status: 'loading' } | { status: 'error'; error: unknown } | { status: 'ready'; days: TimelineDay[]; version: number }

export interface PhotoStream {
  status: 'loading' | 'error' | 'ready'
  error: unknown
  /** Photos per day over the whole library, newest first. */
  days: readonly TimelineDay[]
  /** The photos loaded so far, by day; a day is complete once its length equals its count. */
  byDay: ReadonlyMap<string, readonly Photo[]>
  /** Every loaded photo by id. */
  photoById: ReadonlyMap<string, Photo>
  /** Says which days a part of the screen (`source`) needs now; their missing chunks are fetched (replaces that source's previous wish). */
  want: (source: string, dates: readonly string[]) => void
  /** Fetches the timeline again; days whose count changed are fetched again when they are wanted. */
  reload: () => void
  /** Drops photos from the loaded days at once (trashed or deleted), before the timeline catches up. */
  remove: (ids: ReadonlySet<string>) => void
  /** Changes loaded photos in place (a heart, a hidden mark) before the server's answer is fetched again. */
  patch: (ids: ReadonlySet<string>, change: Partial<Photo>) => void
}

/**
 * The photo stream: the day counts of the whole library first, then the photos of the days the
 * screen asks for, in chunks. Layout and scrolling work from the counts, so jumping far never
 * has to load what is in between. The filter is read when the screen mounts: a screen for another
 * filter is a new mount (a `key`).
 */
export function usePhotoStream(filter: PhotoFilter): PhotoStream {
  const [fixed] = useState(filter)
  const [timeline, setTimeline] = useState<Timeline>({ status: 'loading' })
  const [byDay, setByDay] = useState<ReadonlyMap<string, readonly Photo[]>>(() => new Map())
  const days = useMemo(() => (timeline.status === 'ready' ? timeline.days : []), [timeline])
  const version = timeline.status === 'ready' ? timeline.version : 0
  const chunks = useMemo(() => chunkDays(days, CHUNK_PHOTOS), [days])

  const latest = useRef({ days, byDay, chunks, version })
  const wanted = useRef(new Map<string, ReadonlySet<string>>())
  const started = useRef(new Set<string>())
  const running = useRef(0)
  const alive = useRef(true)
  const retry = useRef<number | undefined>(undefined)
  const abort = useRef(new AbortController())

  const pump = useCallback(function pump() {
    const { days: all, byDay: loaded, chunks: parts, version: v } = latest.current
    if (v === 0) return
    const counts = new Map(all.map((d) => [d.date, d.count]))
    const fresh = (chunk: Chunk) => chunk.dates.every((date) => loaded.get(date)?.length === counts.get(date))
    for (const chunk of parts) {
      if (running.current >= CONCURRENT_CHUNKS) return
      const key = `${v}|${chunk.id}`
      if (started.current.has(key) || !chunk.dates.some((date) => [...wanted.current.values()].some((set) => set.has(date))) || fresh(chunk)) continue
      started.current.add(key)
      running.current += 1
      fetchPhotoRange(fixed, chunk.from, chunk.to, abort.current.signal)
        .then((photos) => {
          if (!alive.current) return
          const grouped = new Map<string, Photo[]>(chunk.dates.map((date) => [date, []]))
          for (const photo of photos) {
            const day = dayOf(photo)
            grouped.set(day, [...(grouped.get(day) ?? []), photo])
          }
          setByDay((prev) => new Map([...prev, ...grouped]))
        })
        .catch(() => {
          started.current.delete(key) // a failed chunk is tried again shortly, while it is still wanted
          if (alive.current) retry.current = window.setTimeout(() => pump(), RETRY_MS)
        })
        .finally(() => {
          running.current -= 1
          if (alive.current) pump()
        })
    }
  }, [fixed])

  useEffect(() => {
    latest.current = { days, byDay, chunks, version }
    pump()
  }, [days, byDay, chunks, version, pump])

  useEffect(() => {
    alive.current = true
    const controller = new AbortController() // a fresh one per mount: the previous mount's was aborted by its cleanup
    abort.current = controller
    return () => {
      alive.current = false
      controller.abort()
      window.clearTimeout(retry.current)
    }
  }, [])

  const reload = useCallback(() => {
    setTimeline((prev) => (prev.status === 'error' ? { status: 'loading' } : prev))
    fetchTimeline(fixed, abort.current.signal).then(
      (next) => setTimeline((prev) => ({ status: 'ready', days: next, version: (prev.status === 'ready' ? prev.version : 0) + 1 })),
      (error: unknown) => {
        if (alive.current && !(error instanceof DOMException && error.name === 'AbortError')) setTimeline((prev) => (prev.status === 'ready' ? prev : { status: 'error', error }))
      },
    )
  }, [fixed])

  useEffect(() => {
    reload()
  }, [reload])

  const want = useCallback(
    (source: string, dates: readonly string[]) => {
      wanted.current.set(source, new Set(dates))
      pump()
    },
    [pump],
  )

  const remove = useCallback((ids: ReadonlySet<string>) => {
    setByDay((prev) => {
      const next = new Map(prev)
      for (const [date, photos] of prev) if (photos.some((p) => ids.has(p.id))) next.set(date, photos.filter((p) => !ids.has(p.id)))
      return next
    })
  }, [])

  const patch = useCallback((ids: ReadonlySet<string>, change: Partial<Photo>) => {
    setByDay((prev) => {
      const next = new Map(prev)
      for (const [date, photos] of prev) if (photos.some((p) => ids.has(p.id))) next.set(date, photos.map((p) => (ids.has(p.id) ? { ...p, ...change } : p)))
      return next
    })
  }, [])

  const photoById = useMemo(() => new Map([...byDay.values()].flatMap((photos) => photos.map((p) => [p.id, p] as const))), [byDay])

  return useMemo(
    () => ({ status: timeline.status, error: timeline.status === 'error' ? timeline.error : undefined, days, byDay, photoById, want, reload, remove, patch }),
    [timeline, days, byDay, photoById, want, reload, remove, patch],
  )
}
