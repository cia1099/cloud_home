import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchAreaPage, type Bounds, type Photo } from '../api/photos'

const PAGE = 120
/** Details are fetched a little beyond the last visible tile, so scrolling does not wait. */
const AHEAD = PAGE

interface Run {
  bounds: Bounds
  cursor: string | null
  loaded: number
  done: boolean
  busy: boolean
  abort: AbortController
}

/**
 * The details (name, favorite, can the browser show it) of the photos in `bounds`, a page at a time as the grid
 * scrolls: `GET /photos?bbox=` in the grid's own order. Tiles show from the map's points without waiting for them.
 * `refresh` starts over when photos changed.
 */
export function useAreaItems(bounds: Bounds | null): { items: ReadonlyMap<string, Photo>; onVisible: (lastIndex: number) => void; refresh: () => void } {
  const [items, setItems] = useState<ReadonlyMap<string, Photo>>(new Map())
  const need = useRef(0)
  const run = useRef<Run | null>(null)

  const pump = useCallback(async function step(): Promise<void> {
    const current = run.current
    if (!current || current.busy || current.done || current.loaded >= need.current + AHEAD) return
    current.busy = true
    try {
      const page = await fetchAreaPage(current.bounds, current.cursor, PAGE, current.abort.signal)
      if (run.current !== current) return
      setItems((prev) => {
        const next = new Map(prev)
        for (const photo of page.items) next.set(photo.id, photo)
        return next
      })
      current.loaded += page.items.length
      current.cursor = page.next
      current.done = page.next === null
    } catch {
      if (run.current === current) current.done = true // a failed page leaves the tiles without details; they still show
    } finally {
      current.busy = false
    }
    if (run.current === current) void step()
  }, [])

  const start = useCallback(
    (area: Bounds | null) => {
      run.current?.abort.abort()
      run.current = area ? { bounds: area, cursor: null, loaded: 0, done: false, busy: false, abort: new AbortController() } : null
      void pump()
    },
    [pump],
  )

  useEffect(() => {
    start(bounds)
    return () => run.current?.abort.abort()
  }, [bounds, start])

  const onVisible = useCallback(
    (lastIndex: number) => {
      need.current = lastIndex + 1
      void pump()
    },
    [pump],
  )
  const refresh = useCallback(() => start(run.current?.bounds ?? null), [start])
  return { items, onVisible, refresh }
}
