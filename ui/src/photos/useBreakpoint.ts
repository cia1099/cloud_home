import { useSyncExternalStore } from 'react'
import { breakpointOf, type Breakpoint } from './layout'

function subscribe(callback: () => void): () => void {
  window.addEventListener('resize', callback)
  return () => window.removeEventListener('resize', callback)
}

/** phone < 700, tablet 700-1099, desktop >= 1100 (the viewport media queries of the app, as a value). */
export function useBreakpoint(): Breakpoint {
  return useSyncExternalStore(subscribe, () => breakpointOf(window.innerWidth))
}
