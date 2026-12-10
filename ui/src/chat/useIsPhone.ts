import { useSyncExternalStore } from 'react'

const QUERY = '(max-width: 699px)'

function subscribe(callback: () => void): () => void {
  const list = window.matchMedia(QUERY)
  list.addEventListener('change', callback)
  return () => list.removeEventListener('change', callback)
}

/** Phone-width layout (design/chat-security-spec.md section 8). */
export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches)
}
