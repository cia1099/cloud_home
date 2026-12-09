import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { fetchPhotoPage, PHOTO_PAGE_SIZE, type Photo } from '../api/photos'
import type { PhotoStream } from './usePhotoStream'

/** The one "day" a manual album is laid out under: its photos are in album order, not grouped by date. */
export const FLAT = 'album'

type Loaded = { status: 'loading' } | { status: 'error'; error: unknown } | { status: 'ready'; photos: Photo[] }

/**
 * A manual album as a `PhotoStream` with a single group: the pages of `GET /photos?album=` are followed
 * to the end (an album is at most a few thousand photos) and shown in the album's own order.
 */
export function useAlbumStream(albumId: string): PhotoStream & { photos: readonly Photo[] } {
  const [state, setState] = useState<Loaded>({ status: 'loading' })
  const alive = useRef(true)
  const abort = useRef(new AbortController())

  const reload = useCallback(() => {
    const signal = abort.current.signal
    void (async () => {
      const photos: Photo[] = []
      let cursor: string | null = null
      try {
        do {
          const page: { items: Photo[]; next: string | null } = await fetchPhotoPage({ album: albumId }, cursor, PHOTO_PAGE_SIZE, signal)
          photos.push(...page.items)
          cursor = page.next
        } while (cursor)
        if (alive.current) setState({ status: 'ready', photos })
      } catch (error) {
        if (alive.current && !(error instanceof DOMException && error.name === 'AbortError')) setState((prev) => (prev.status === 'ready' ? prev : { status: 'error', error }))
      }
    })()
  }, [albumId])

  useEffect(() => {
    alive.current = true
    const controller = new AbortController()
    abort.current = controller
    reload()
    return () => {
      alive.current = false
      controller.abort()
    }
  }, [reload])

  const remove = useCallback((ids: ReadonlySet<string>) => setState((prev) => (prev.status === 'ready' ? { status: 'ready', photos: prev.photos.filter((p) => !ids.has(p.id)) } : prev)), [])
  const patch = useCallback(
    (ids: ReadonlySet<string>, change: Partial<Photo>) => setState((prev) => (prev.status === 'ready' ? { status: 'ready', photos: prev.photos.map((p) => (ids.has(p.id) ? { ...p, ...change } : p)) } : prev)),
    [],
  )
  const want = useCallback(() => undefined, [])

  const photos = useMemo(() => (state.status === 'ready' ? state.photos : []), [state])
  return useMemo(
    () => ({
      status: state.status,
      error: state.status === 'error' ? state.error : undefined,
      days: photos.length > 0 ? [{ date: FLAT, count: photos.length }] : [],
      byDay: new Map([[FLAT, photos]]),
      sections: null,
      photoById: new Map(photos.map((p) => [p.id, p])),
      bucketOf: () => FLAT,
      photos,
      want,
      reload,
      remove,
      patch,
    }),
    [state, photos, want, reload, remove, patch],
  )
}
