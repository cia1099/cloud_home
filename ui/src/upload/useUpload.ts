import { createContext, useContext, useSyncExternalStore } from 'react'
import type { Snapshot, UploadStore } from './store'

export const UploadContext = createContext<UploadStore | null>(null)

/** The queue itself, for queuing and controlling uploads. Using it alone never re-renders. */
export function useUploadStore(): UploadStore {
  const store = useContext(UploadContext)
  if (!store) throw new Error('useUploadStore outside UploadProvider')
  return store
}

/** One thing out of the queue's state; `select` must return the same value for the same state. */
export function useUploads<T>(select: (snapshot: Snapshot) => T): T {
  const store = useUploadStore()
  return useSyncExternalStore(store.subscribe, () => select(store.getSnapshot()))
}
