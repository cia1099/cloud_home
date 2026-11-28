import { useCallback, useEffect, useRef, useState } from 'react'
import { useStreamEvent } from '../sse/useEventStream'

export type Loaded<T> = { status: 'loading' } | { status: 'error'; error: unknown } | { status: 'ready'; data: T }

/**
 * Loads data once per mount and again on `reload` (and, with `live`, when the server says photo
 * collections changed). Already shown data stays while a reload runs or fails.
 */
export function useLoad<T>(load: (signal: AbortSignal) => Promise<T>, live = false): { state: Loaded<T>; reload: () => void } {
  const [state, setState] = useState<Loaded<T>>({ status: 'loading' })
  const latest = useRef(load)
  const abort = useRef<AbortController | null>(null)
  useEffect(() => {
    latest.current = load
  })

  const reload = useCallback(() => {
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    setState((prev) => (prev.status === 'error' ? { status: 'loading' } : prev))
    latest.current(controller.signal).then(
      (data) => setState({ status: 'ready', data }),
      (error: unknown) => {
        if (!(error instanceof DOMException && error.name === 'AbortError')) setState((prev) => (prev.status === 'ready' ? prev : { status: 'error', error }))
      },
    )
  }, [])

  useEffect(() => {
    reload()
    return () => abort.current?.abort()
  }, [reload])

  useStreamEvent('photos.changed', () => {
    if (live) reload()
  })
  return { state, reload }
}
