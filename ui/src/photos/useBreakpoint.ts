import { useSyncExternalStore } from 'react'
import { breakpointOf, type Breakpoint } from './layout'

function subscribe(callback: () => void): () => void {
  window.addEventListener('resize', callback)
  return () => window.removeEventListener('resize', callback)
}

/** A window under 500 px high (a phone held sideways): the lightbox has a layout of its own. */
export function useShort(): boolean {
  return useSyncExternalStore(subscribe, () => window.innerHeight < 500)
}

/** A window narrower than `px`, for what CSS cannot swap (a label's words). */
export function useNarrowerThan(px: number): boolean {
  return useSyncExternalStore(subscribe, () => window.innerWidth < px)
}

/** phone < 700, tablet 700-1099, desktop >= 1100 (the viewport media queries of the app, as a value). */
export function useBreakpoint(): Breakpoint {
  return useSyncExternalStore(subscribe, () => breakpointOf(window.innerWidth))
}
