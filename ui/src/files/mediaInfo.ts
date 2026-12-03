import { useEffect, useRef, useState } from 'react'
import type { MediaApi, MediaInfo } from '../api/media'

/** At most this many info requests are in flight: the server makes posters lazily (two at a time), so a long folder must not flood it. */
const INFO_CONCURRENCY = 3

/** Runs tasks with a concurrency limit, first in first out; a task whose signal aborts while it waits never starts. */
export function createQueue(limit: number): <T>(task: () => Promise<T>, signal: AbortSignal) => Promise<T> {
  let running = 0
  const waiting: (() => void)[] = []
  const pump = () => {
    while (running < limit && waiting.length > 0) waiting.shift()?.()
  }
  return (task, signal) =>
    new Promise((resolve, reject) => {
      const start = () => {
        if (signal.aborted) {
          reject(new DOMException('Aborted', 'AbortError'))
          return
        }
        running++
        task()
          .then(resolve, reject)
          .finally(() => {
            running--
            pump()
          })
      }
      waiting.push(start)
      pump()
    })
}

const enqueue = createQueue(INFO_CONCURRENCY)
/** Per page load, keyed by poster URL. `null` means the server could not tell (shown as a plain icon). */
const known = new Map<string, MediaInfo | null>()
/** One request per file however many components ask (a tile and its list cell); it is dropped when the last asker leaves before it started. */
const pending = new Map<string, { promise: Promise<MediaInfo | null>; askers: number; controller: AbortController }>()

function ask(media: MediaApi): () => void {
  const key = media.posterUrl
  let entry = pending.get(key)
  if (!entry) {
    const controller = new AbortController()
    const promise = enqueue(() => media.info(controller.signal), controller.signal).then(
      (info): MediaInfo | null => info,
      (error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') throw error
        return null
      },
    )
    entry = { promise, askers: 0, controller }
    pending.set(key, entry)
    const made = entry
    promise
      .then((info) => known.set(key, info))
      .catch(() => undefined) // Aborted: nobody is waiting any more.
      .finally(() => {
        if (pending.get(key) === made) pending.delete(key)
      })
  }
  entry.askers++
  const mine = entry
  return () => {
    mine.askers--
    if (mine.askers > 0) return
    mine.controller.abort()
    if (pending.get(key) === mine) pending.delete(key)
  }
}

/** Duration, tags and poster availability of one media file; fetched once when it first appears on screen, then remembered. */
export function useMediaInfo(media: MediaApi | null): MediaInfo | null {
  const key = media?.posterUrl ?? null
  const [, rerender] = useState(0)
  const cached = key === null ? null : (known.get(key) ?? null)
  const missing = key !== null && !known.has(key)
  const latest = useRef(media)
  useEffect(() => {
    latest.current = media
  })

  useEffect(() => {
    const current = latest.current
    if (!current || !missing || key === null) return
    const release = ask(current)
    let live = true
    pending
      .get(key)
      ?.promise.then(() => live && rerender((n) => n + 1))
      .catch(() => undefined)
    return () => {
      live = false
      release()
    }
  }, [missing, key])

  return cached
}
