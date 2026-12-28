import { useEffect, useLayoutEffect, useRef } from 'react'

/** What a floating menu opens next to: the button that opened it, or the point of a right-click or long press. */
export type Anchor = Element | { x: number; y: number }

/** Distance kept to the window edges, to the anchoring button, and the least height worth opening beside it. */
const EDGE = 12
const GAP = 6
const MIN_HEIGHT = 160

export interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

export interface Placement {
  left: number
  top: number
  maxHeight: number
  /** The corner the pop animation grows from. */
  origin: string
}

/**
 * Where a menu of `width` x `height` goes in a window: below the anchor, above it when only that fits, else on the roomier side
 * with its own scroll. It lines up with the anchor's edge that is nearer to the window edge and is never outside the window.
 * A point (`gap` 0 and no size) may be covered when neither side fits; a button may not, unless the window is too low for that.
 */
export function place(anchor: Box, width: number, height: number, view: { width: number; height: number }): Placement {
  const point = anchor.left === anchor.right && anchor.top === anchor.bottom
  const gap = point ? 0 : GAP
  const clamp = (value: number, size: number, limit: number) => Math.max(EDGE, Math.min(value, limit - size - EDGE))

  const fromStart = point ? anchor.left + width <= view.width - EDGE : (anchor.left + anchor.right) / 2 < view.width / 2
  const left = clamp(fromStart ? anchor.left : anchor.right - width, width, view.width)

  const whole = view.height - 2 * EDGE
  const below = view.height - EDGE - anchor.bottom - gap
  const above = anchor.top - gap - EDGE
  let down = true
  let maxHeight = whole
  let top: number
  if (height <= below) top = anchor.bottom + gap
  else if (height <= above) {
    down = false
    top = anchor.top - gap - height
  } else if (point || Math.max(below, above) < MIN_HEIGHT) top = clamp(anchor.bottom, Math.min(height, whole), view.height)
  else {
    down = below >= above
    maxHeight = down ? below : above
    top = down ? anchor.bottom + gap : EDGE
  }
  return { left, top, maxHeight, origin: `${down ? 'top' : 'bottom'} ${fromStart ? 'left' : 'right'}` }
}

const boxOf = (anchor: Anchor): Box => (anchor instanceof Element ? anchor.getBoundingClientRect() : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y })

/**
 * The one mechanism for menus. The element (give it `popover="manual"` and the `floating` class) is shown in the top layer where
 * it stands, so the window is its containing block whatever its ancestors do, it lies above dialogs and stays usable inside one.
 * It follows its button on resize and scroll; a menu opened at a point, or whose button went away, closes instead.
 */
export function useFloating(anchor: Anchor, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null)

  const position = () => {
    const element = ref.current
    if (!element) return
    element.style.left = '0px'
    element.style.top = '0px'
    const height = element.scrollHeight + element.offsetHeight - element.clientHeight
    const at = place(boxOf(anchor), element.offsetWidth, height, { width: document.documentElement.clientWidth, height: window.innerHeight })
    Object.assign(element.style, { left: `${at.left}px`, top: `${at.top}px`, maxHeight: `${at.maxHeight}px`, transformOrigin: at.origin })
  }

  // Declared first: a closed popover has no size to measure. (jsdom has no popover.)
  useLayoutEffect(() => ref.current?.showPopover?.(), [])
  useLayoutEffect(position)

  useEffect(() => {
    let frame = 0
    const follow = (event: Event) => {
      if (event.target instanceof Node && ref.current?.contains(event.target)) return // the menu's own scroll
      if (!(anchor instanceof Element)) return onClose()
      cancelAnimationFrame(frame)
      // A frame later: a resize can move the button through a re-render of its own.
      frame = requestAnimationFrame(() => {
        const box = anchor.getBoundingClientRect()
        const gone = !anchor.isConnected || box.width === 0 || box.bottom <= 0 || box.top >= window.innerHeight || box.right <= 0 || box.left >= window.innerWidth
        if (gone) onClose()
        else position()
      })
    }
    window.addEventListener('resize', follow)
    window.addEventListener('scroll', follow, true)
    // An element that goes full screen is stacked above the open menu.
    document.addEventListener('fullscreenchange', onClose)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', follow)
      window.removeEventListener('scroll', follow, true)
      document.removeEventListener('fullscreenchange', onClose)
    }
  })

  return ref
}
