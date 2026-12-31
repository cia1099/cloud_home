import { useLayoutEffect, useRef, type MouseEvent, type RefObject } from 'react'
import { useLocation, useNavigationType } from 'react-router'

/** Settings and the pages a row of it opens. */
const PAGES = /^\/(settings(\/.*)?|storage|update|admin)$/

/** Where a page was left: how far it was scrolled, and the link that was followed. */
interface Spot {
  top: number
  row: string
}

/** How long the rows of a page may take to arrive with the answers of the box. */
const SETTLE_MS = 3000
const TAKE_OVER = ['pointerdown', 'wheel', 'touchstart', 'keydown'] as const

/** Without a spot the page starts at the top. With one, puts it back where it was left and focuses the followed link, again while the page fills, until the person takes over. */
function returnTo(content: HTMLElement, spot: Spot | undefined): (() => void) | undefined {
  if (!spot) {
    content.scrollTop = 0
    return
  }
  const { top, row } = spot
  let focused = false
  const apply = () => {
    if (!focused) {
      const link = content.querySelector<HTMLElement>(`a[href=${JSON.stringify(row)}]`)
      link?.focus({ preventScroll: true })
      focused = link !== null
    }
    content.scrollTop = top
  }
  const observer = new MutationObserver(apply)
  const stop = () => {
    observer.disconnect()
    window.clearTimeout(timer)
    for (const type of TAKE_OVER) window.removeEventListener(type, stop, true)
  }
  const timer = window.setTimeout(stop, SETTLE_MS)
  for (const type of TAKE_OVER) window.addEventListener(type, stop, true)
  observer.observe(content, { childList: true, subtree: true })
  apply()
  return stop
}

/**
 * The app scrolls inside its own container, which the browser does not restore (R-127). Coming back to a page behind
 * whose row one went, by the browser's Back or a back link, returns to the same place with the focus on that row;
 * every other arrival starts at the top. The returned handler goes on the container, to see which link is followed.
 */
export function useReturnToRow(content: RefObject<HTMLElement | null>) {
  const { key, pathname, hash, state } = useLocation()
  const type = useNavigationType()
  const left = useRef({ byEntry: new Map<string, Spot>(), byPath: new Map<string, Spot>() })
  const shown = useRef({ key, pathname })

  useLayoutEffect(() => {
    const samePage = shown.current.key !== key && shown.current.pathname === pathname
    shown.current = { key, pathname }
    const element = content.current
    // An address with a fragment says itself where to start.
    if (!element || samePage || hash || !PAGES.test(pathname)) return
    const back = (state as { back?: boolean } | null)?.back
    const spot = type === 'POP' ? left.current.byEntry.get(key) : back ? left.current.byPath.get(pathname) : undefined
    return returnTo(element, spot)
  }, [content, key, pathname, hash, state, type])

  return (event: MouseEvent) => {
    if (!PAGES.test(pathname) || !content.current || !(event.target instanceof Element)) return
    // A back link leaves nothing to come back to.
    const row = event.target.closest('a[href]:not(.chat-back)')?.getAttribute('href')
    if (!row) return
    const spot = { top: content.current.scrollTop, row }
    left.current.byEntry.set(key, spot)
    left.current.byPath.set(pathname, spot)
  }
}
