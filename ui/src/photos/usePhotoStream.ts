import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { dayOf, fetchAllPhotos, fetchPhotoRange, fetchPlaces, fetchTimeline, type Photo, type PhotoFilter, type TimelineDay } from '../api/photos'
import { buildSections, sectionDays, sectionFilter, type Section } from './sections'
import { chunkDays, type Chunk } from './timeline'

/** Photos fetched with one request (a day with more is followed by its further pages). */
const CHUNK_PHOTOS = 400
const CONCURRENT_CHUNKS = 3
const RETRY_MS = 3000

/** How the photos are bucketed: by day (the timeline) or by place (country bands, cities, No Location). */
export type StreamMode = 'date' | 'place'

interface Loaded {
  days: readonly TimelineDay[]
  /** The By Place sections, in order; null by date. */
  sections: Section[] | null
}

type Timeline = { status: 'loading' } | { status: 'error'; error: unknown } | ({ status: 'ready'; version: number } & Loaded)

interface Source {
  load: (filter: PhotoFilter, signal: AbortSignal) => Promise<Loaded>
  chunks: (days: readonly TimelineDay[]) => Chunk[]
  /** The photos of one chunk by bucket. */
  fetch: (filter: PhotoFilter, chunk: Chunk, loaded: Loaded, signal: AbortSignal) => Promise<Map<string, Photo[]>>
}

const SOURCES: Record<StreamMode, Source> = {
  date: {
    load: (filter, signal) => fetchTimeline(filter, signal).then((days) => ({ days, sections: null })),
    chunks: (days) => chunkDays(days, CHUNK_PHOTOS),
    fetch: async (filter, chunk, _loaded, signal) => {
      const grouped = new Map<string, Photo[]>(chunk.dates.map((date) => [date, []]))
      for (const photo of await fetchPhotoRange(filter, chunk.from, chunk.to, signal)) {
        const day = dayOf(photo)
        grouped.set(day, [...(grouped.get(day) ?? []), photo])
      }
      return grouped
    },
  },
  place: {
    load: (filter, signal) =>
      fetchPlaces(filter, signal).then((places) => {
        const sections = buildSections(places)
        return { days: sectionDays(sections), sections }
      }),
    // A section is one request series of its own: every city and No Location is a chunk.
    chunks: (days) => days.filter((d) => d.count > 0).map((d) => ({ id: d.date, from: d.date, to: d.date, dates: [d.date] })),
    fetch: async (filter, chunk, loaded, signal) => {
      const section = loaded.sections?.find((s) => s.key === chunk.id)
      const own = section && sectionFilter(section)
      return new Map([[chunk.id, own ? await fetchAllPhotos({ ...filter, ...own }, signal) : []]])
    },
  },
}

export interface PhotoStream {
  status: 'loading' | 'error' | 'ready'
  error: unknown
  /** The buckets of the whole library in display order with their photo counts: days (newest first), or By Place sections. */
  days: readonly TimelineDay[]
  /** The By Place sections (`days` are their keys); null when the stream is by date. */
  sections: readonly Section[] | null
  /** The photos loaded so far, by bucket; a bucket is complete once its length equals its count. */
  byDay: ReadonlyMap<string, readonly Photo[]>
  /** Every loaded photo by id. */
  photoById: ReadonlyMap<string, Photo>
  /** The bucket a loaded photo is in. */
  bucketOf: (photo: Photo) => string
  /** Says which buckets a part of the screen (`source`) needs now; their missing chunks are fetched (replaces that source's previous wish). */
  want: (source: string, dates: readonly string[]) => void
  /** Fetches the buckets again; those whose count changed are fetched again when they are wanted. */
  reload: () => void
  /** Drops photos from the loaded buckets at once (trashed or deleted), before the counts catch up. */
  remove: (ids: ReadonlySet<string>) => void
  /** Changes loaded photos in place (a heart, a hidden mark) before the server's answer is fetched again. */
  patch: (ids: ReadonlySet<string>, change: Partial<Photo>) => void
}

const NO_DAYS: readonly TimelineDay[] = []

/**
 * The photo stream: the bucket counts of the whole library first, then the photos of the buckets the
 * screen asks for, in chunks. Layout and scrolling work from the counts, so jumping far never
 * has to load what is in between. The filter and the mode are read when the screen mounts: a screen
 * for another filter or mode is a new mount (a `key`).
 */
export function usePhotoStream(filter: PhotoFilter, mode: StreamMode = 'date'): PhotoStream {
  const [fixed] = useState(filter)
  const [fixedMode] = useState(mode)
  const source = SOURCES[fixedMode]
  const [timeline, setTimeline] = useState<Timeline>({ status: 'loading' })
  const [byDay, setByDay] = useState<ReadonlyMap<string, readonly Photo[]>>(() => new Map())
  const days = timeline.status === 'ready' ? timeline.days : NO_DAYS
  const sections = timeline.status === 'ready' ? timeline.sections : null
  const version = timeline.status === 'ready' ? timeline.version : 0
  const chunks = useMemo(() => source.chunks(days), [source, days])

  const latest = useRef({ days, byDay, chunks, version, sections })
  const wanted = useRef(new Map<string, ReadonlySet<string>>())
  const started = useRef(new Set<string>())
  const running = useRef(0)
  const alive = useRef(true)
  const retry = useRef<number | undefined>(undefined)
  const abort = useRef(new AbortController())

  const pump = useCallback(function pump() {
    const { days: all, byDay: loaded, chunks: parts, version: v, sections: named } = latest.current
    if (v === 0) return
    const counts = new Map(all.map((d) => [d.date, d.count]))
    const fresh = (chunk: Chunk) => chunk.dates.every((date) => loaded.get(date)?.length === counts.get(date))
    // The neighbours of the open photo come first.
    const urgent = wanted.current.get('lightbox')
    const first = (chunk: Chunk) => chunk.dates.some((date) => urgent?.has(date))
    for (const chunk of [...parts.filter(first), ...parts.filter((chunk) => !first(chunk))]) {
      if (running.current >= CONCURRENT_CHUNKS) return
      const key = `${v}|${chunk.id}`
      if (started.current.has(key) || !chunk.dates.some((date) => [...wanted.current.values()].some((set) => set.has(date))) || fresh(chunk)) continue
      started.current.add(key)
      running.current += 1
      source
        .fetch(fixed, chunk, { days: all, sections: named }, abort.current.signal)
        .then((grouped) => {
          if (alive.current) setByDay((prev) => new Map([...prev, ...grouped]))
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
  }, [fixed, source])

  useEffect(() => {
    latest.current = { days, byDay, chunks, version, sections }
    pump()
  }, [days, byDay, chunks, version, sections, pump])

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
    source.load(fixed, abort.current.signal).then(
      (next) => setTimeline((prev) => ({ ...next, status: 'ready', version: (prev.status === 'ready' ? prev.version : 0) + 1 })),
      (error: unknown) => {
        if (alive.current && !(error instanceof DOMException && error.name === 'AbortError')) setTimeline((prev) => (prev.status === 'ready' ? prev : { status: 'error', error }))
      },
    )
  }, [fixed, source])

  useEffect(() => {
    reload()
  }, [reload])

  const want = useCallback(
    (name: string, dates: readonly string[]) => {
      wanted.current.set(name, new Set(dates))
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
  const bucketById = useMemo(() => new Map([...byDay].flatMap(([bucket, photos]) => photos.map((p) => [p.id, bucket] as const))), [byDay])
  const bucketOf = useCallback((photo: Photo) => bucketById.get(photo.id) ?? dayOf(photo), [bucketById])

  return useMemo(
    () => ({ status: timeline.status, error: timeline.status === 'error' ? timeline.error : undefined, days, sections, byDay, photoById, bucketOf, want, reload, remove, patch }),
    [timeline, days, sections, byDay, photoById, bucketOf, want, reload, remove, patch],
  )
}
