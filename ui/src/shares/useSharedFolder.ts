import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '../api/client'
import type { FolderListing } from '../api/shares'
import type { SharedSource } from './sources'

export type SharedFolder =
  | { status: 'loading' }
  | { status: 'ready'; listing: FolderListing }
  | { status: 'error'; error: unknown }
  /** The share works, but this folder is not in it any more. */
  | { status: 'folder_gone'; rootName: string }
  /** The share itself is gone (stopped, expired, or its folder deleted). */
  | { status: 'gone' }

/** The answers that mean "not there (any more)", as opposed to "could not ask". */
export const isGone = (error: unknown): error is ApiError => error instanceof ApiError && [400, 404, 410].includes(error.status)

async function load(source: SharedSource, folderId: string | null, signal: AbortSignal): Promise<SharedFolder> {
  try {
    return { status: 'ready', listing: await source.list(folderId, signal) }
  } catch (error) {
    if (signal.aborted) throw error
    if (!isGone(error)) return { status: 'error', error }
    if (folderId === null || error.status === 410) return { status: 'gone' }
    // A missing subfolder or a missing share? The shared folder itself tells.
    const root = await load(source, null, signal)
    if (root.status === 'ready') return { status: 'folder_gone', rootName: root.listing.path[0].name }
    return root
  }
}

/**
 * One folder of a shared folder. A folder seen before shows at once while it is asked for again; `reload` refreshes
 * what is on screen and keeps it when the box cannot be reached. It resolves with what the answer was.
 */
export function useSharedFolder(source: SharedSource, folderId: string | null) {
  const key = folderId ?? ''
  const [seen] = useState(() => new Map<string, FolderListing>())
  const [loaded, setLoaded] = useState<{ key: string; state: SharedFolder } | null>(null)

  // An answer for a folder that is no longer shown is dropped (unless it says the share is gone).
  const shown = useRef(key)
  useEffect(() => {
    shown.current = key
  })

  const settle = useCallback(
    (next: SharedFolder): SharedFolder['status'] => {
      if (next.status === 'ready') seen.set(key, next.listing)
      else if (next.status !== 'error') seen.delete(key)
      if (shown.current !== key && next.status !== 'gone') return next.status
      setLoaded((previous) => (next.status === 'error' && previous?.key === key && previous.state.status === 'ready' ? previous : { key, state: next }))
      return next.status
    },
    [key, seen],
  )

  useEffect(() => {
    const controller = new AbortController()
    load(source, folderId, controller.signal).then(
      (next) => {
        if (!controller.signal.aborted) settle(next)
      },
      () => undefined, // aborted: another folder is shown
    )
    return () => controller.abort()
  }, [source, folderId, settle])

  const reload = useCallback(() => load(source, folderId, new AbortController().signal).then(settle), [source, folderId, settle])

  const cached = seen.get(key)
  // A share that is gone stays gone, whatever folder is asked for.
  const state: SharedFolder =
    loaded && (loaded.key === key || loaded.state.status === 'gone') ? loaded.state : cached ? { status: 'ready', listing: cached } : { status: 'loading' }
  return { state, reload }
}
