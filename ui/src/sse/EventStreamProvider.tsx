import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { fetchMe } from '../api/auth'
import { accountLost, API_BASE, onAccountChanged } from '../api/client'
import { backoffDelay } from './backoff'
import { STREAM_EVENTS, StreamContext, type Listener, type StreamEvent, type StreamStatus } from './useEventStream'

/**
 * One SSE connection for the signed-in app while its tab is shown. The cookie authenticates it; no token is handled in JS.
 * A hidden tab holds none: over plain HTTP a browser opens at most 6 connections to the box, for all tabs together, and a
 * seventh tab would not load (B-027). Shown again, it connects and tells every listener to load again.
 */
export function EventStreamProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<StreamStatus>('connecting')
  const listeners = useRef(new Map<StreamEvent, Set<Listener>>())

  useEffect(() => {
    let source: EventSource | undefined
    let timer: number | undefined
    let attempt = 0
    let missed = false

    const later = () => {
      timer = window.setTimeout(connect, backoffDelay(attempt++))
    }

    const connect = () => {
      const stream = new EventSource(`${API_BASE}/events/stream`)
      source = stream
      // The stream cannot name the tab's account, and it opens with whatever cookie the browser has by then: nothing of a
      // connection is used before an ordinary request, which does name it, has been answered.
      let confirmed = Promise.resolve(false)
      stream.onopen = () => {
        const check = fetchMe().then(
          () => true,
          () => false,
        )
        confirmed = check
        void check.then((ok) => {
          // Closed or cut off meanwhile: there is nothing to say about this connection.
          if (check !== confirmed || stream.readyState !== EventSource.OPEN) return
          if (ok) {
            attempt = 0
            setStatus('open')
            if (missed) listeners.current.forEach((set) => set.forEach((listener) => listener(undefined)))
            missed = false
          } else {
            stream.close()
            setStatus('reconnecting')
            later()
          }
        })
      }
      for (const name of STREAM_EVENTS) {
        stream.addEventListener(name, (event) => {
          let data: unknown
          try {
            data = JSON.parse((event as MessageEvent<string>).data)
          } catch {
            return
          }
          void confirmed.then((ok) => {
            if (ok && !accountLost()) listeners.current.get(name)?.forEach((listener) => listener(data))
          })
        })
      }
      stream.onerror = () => {
        setStatus('reconnecting')
        // The browser retries by itself while the connection is merely lost. A CLOSED stream
        // was refused (for example 401 after the session ended): probe /auth/me, which hands
        // a 401 to the session, then try again with backoff.
        if (stream.readyState !== EventSource.CLOSED) return
        stream.close()
        void fetchMe().catch(() => undefined)
        later()
      }
    }

    const close = () => {
      window.clearTimeout(timer)
      source?.close()
    }
    const follow = () => {
      close()
      if (document.visibilityState !== 'hidden') return connect()
      missed = true
      // Not "reconnecting": nothing is wrong, and nobody is looking.
      setStatus('connecting')
    }
    const unfollow = () => document.removeEventListener('visibilitychange', follow)
    const unsubscribe = onAccountChanged(() => {
      unfollow()
      close()
    })
    document.addEventListener('visibilitychange', follow)
    follow()
    return () => {
      unfollow()
      unsubscribe()
      close()
    }
  }, [])

  const subscribe = useCallback((event: StreamEvent, listener: Listener) => {
    const set = listeners.current.get(event) ?? new Set<Listener>()
    set.add(listener)
    listeners.current.set(event, set)
    return () => {
      set.delete(listener)
    }
  }, [])

  const value = useMemo(() => ({ status, subscribe }), [status, subscribe])
  return <StreamContext value={value}>{children}</StreamContext>
}
