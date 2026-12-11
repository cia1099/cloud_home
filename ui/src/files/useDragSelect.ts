import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { applyMarquee, boxOf, clampPoint, edgeSpeed, MARQUEE_SLOP, sameSet, slideSelection, TOUCH_EDGE, type Box, type Point } from './marquee'

/** The rectangle stays this long after release so it can fade out (--d1). */
const FADE_MS = 180
/** Touch: press and hold this long, moving less than `HOLD_SLOP`, selects the item (R-105). */
const HOLD_MS = 450
const HOLD_SLOP = 8
const VIBRATE_MS = 8
/** The settled count is offered to a live region for this long. */
const ANNOUNCE_MS = 1500

interface Gesture {
  pointerId: number
  /** `box`: mouse or pen drags a rectangle; `hold`: a finger waits for the hold; `slide`: the finger after the hold. */
  kind: 'box' | 'hold' | 'slide'
  /** Where the box started, in scroll-content coordinates. */
  start: Point
  startClient: Point
  client: Point
  /** The selection at press: a box or a slide works on a copy of it. */
  base: ReadonlySet<string>
  /** A box with Shift, Cmd or Ctrl toggles against `base`. */
  toggle: boolean
  phase: 'pending' | 'active' | 'cancelled'
  current: ReadonlySet<string>
  /** What Esc, pointercancel and blur put back. */
  restore: ReadonlySet<string>
  /** The held item, its place in the reading order, and whether the slide deselects (it was selected when held). */
  held: string
  anchor: number
  remove: boolean
  timer: number
}

interface DragSelectOptions {
  scroller: RefObject<HTMLElement | null>
  /** Every selectable id in reading order; a slide selects the range between two of them. */
  order: readonly string[]
  selection: ReadonlySet<string>
  /** Height of the scroll content: the rectangle never extends past it. */
  height: number
  /** The ids a rectangle in scroll-content coordinates touches; computed from the layout, not the DOM, so rows that are not rendered count. */
  hitTest: (box: Box) => readonly string[]
  /** Changes whenever `hitTest` would answer differently (the layout): a running gesture is evaluated again. */
  layout: unknown
  /** Whether a mouse press on this target may start a rectangle. */
  canStart: (target: EventTarget | null) => boolean
  /** The id of the item under a touch, or null. */
  itemOf: (target: EventTarget | null) => string | null
  /** Height of a sticky header covering the top of the view: auto-scroll starts below it. */
  topInset?: number
  /** The selection while a gesture runs (the whole new set). */
  onSelect: (ids: ReadonlySet<string>) => void
  /** A touch hold on an item that was not selected: select it and start selecting mode. */
  onHold: (id: string) => void
  /** True while a rectangle or a slide runs (a page keeps its live count quiet then). */
  onActive?: (active: boolean) => void
}

/** The tick of a held item pulses once, so the hold is felt where the eye is. */
function pulse(target: EventTarget | null) {
  const tick = (target as Element | null)?.closest('[role="option"]')?.querySelector('.tk, .tick, .cb')
  if (!tick || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  tick.animate([{ transform: 'scale(1.3)' }, { transform: 'scale(1)' }], { duration: 180, easing: 'ease-out' })
}

/**
 * One selection gesture for every view (R-105): the mouse drags a rectangle over the content (with auto-scroll at the edges),
 * a finger presses and holds an item and then slides over more. The caller forwards its pointer events and supplies the
 * geometry of its own layout.
 */
export function useDragSelect(options: DragSelectOptions) {
  const latest = useRef(options)
  const indexOf = useMemo(() => new Map(options.order.map((id, index) => [id, index])), [options.order])
  const indexes = useRef(indexOf)
  useEffect(() => {
    latest.current = options
    indexes.current = indexOf
  })
  const gesture = useRef<Gesture | null>(null)
  const swallow = useRef(false)
  const frame = useRef(0)
  const fade = useRef<number | null>(null)
  const [box, setBox] = useState<Box | null>(null)
  const [fading, setFading] = useState(false)
  const [active, setActive] = useState(false)
  const [settled, setSettled] = useState<number | null>(null)

  const update = useCallback(() => {
    const g = gesture.current
    const element = latest.current.scroller.current
    if (g?.phase !== 'active' || !element) return
    const rect = element.getBoundingClientRect()
    const here = clampPoint({ x: g.client.x - rect.left, y: g.client.y - rect.top + element.scrollTop }, { width: element.clientWidth, height: latest.current.height })
    const { hitTest, order, onSelect } = latest.current
    let next: Set<string>
    if (g.kind === 'box') {
      const area = boxOf(g.start, here)
      setBox(area)
      next = applyMarquee(g.base, hitTest(area), g.toggle)
    } else {
      const hit = hitTest(boxOf(here, here))[0]
      const at = hit === undefined ? undefined : indexes.current.get(hit)
      if (at === undefined) return // between two items: the slide keeps what it had
      next = slideSelection(g.base, order, g.anchor, at, g.remove)
    }
    if (sameSet(next, g.current)) return
    g.current = next
    onSelect(next)
  }, [])

  const tick = useCallback(
    function step() {
      frame.current = 0
      const g = gesture.current
      const element = latest.current.scroller.current
      if (g?.phase !== 'active' || !element) return
      const rect = element.getBoundingClientRect()
      // On a phone the floating action bar covers the bottom of the scroller: the bottom edge zone starts above it.
      const acts = document.querySelector<HTMLElement>('.selbar .acts')
      const bottom = acts && getComputedStyle(acts).position === 'fixed' ? Math.min(rect.bottom, acts.getBoundingClientRect().top) : rect.bottom
      const delta = edgeSpeed(g.client.y, rect.top + (latest.current.topInset ?? 0), bottom, g.kind === 'slide' ? TOUCH_EDGE : undefined)
      if (delta === 0) return
      const before = element.scrollTop
      element.scrollTop = before + delta
      if (element.scrollTop === before) return // end of the content
      update()
      frame.current = requestAnimationFrame(step)
    },
    [update],
  )

  const settle = useCallback((g: Gesture, final: ReadonlySet<string>) => {
    if (frame.current) cancelAnimationFrame(frame.current)
    frame.current = 0
    swallow.current = true
    setActive(false)
    if (g.kind === 'box') {
      setFading(true)
      fade.current = window.setTimeout(() => {
        setBox(null)
        setFading(false)
      }, FADE_MS)
    }
    setSettled(final.size)
    if (latest.current.scroller.current?.hasPointerCapture(g.pointerId)) latest.current.scroller.current.releasePointerCapture(g.pointerId)
  }, [])

  /** Esc, pointercancel, a second finger and window blur: back to the selection held at press (a slide: at the hold). */
  const cancel = useCallback(() => {
    const g = gesture.current
    if (g?.kind === 'hold') window.clearTimeout(g.timer)
    if (g?.phase !== 'active') return
    if (!sameSet(g.current, g.restore)) latest.current.onSelect(g.restore)
    settle(g, g.restore)
    g.phase = 'cancelled'
  }, [settle])

  useEffect(() => latest.current.onActive?.(active), [active])

  // The count is announced once, when a gesture ends or is cancelled, never while it runs.
  useEffect(() => {
    if (settled === null) return
    const timer = window.setTimeout(() => setSettled(null), ANNOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [settled])

  // The layout changed under a running gesture (days arrived while the rectangle is held): it selects what is there now.
  useEffect(() => {
    if (gesture.current?.phase !== 'active') return
    update()
    if (!frame.current) frame.current = requestAnimationFrame(tick)
  }, [options.layout, update, tick])

  useEffect(() => {
    const element = latest.current.scroller.current
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || gesture.current?.phase !== 'active') return
      event.preventDefault()
      event.stopPropagation() // the first Esc only cancels the drag; a second one clears the selection
      cancel()
    }
    // After the hold the finger belongs to the selection: the view must not scroll under it. Only a non-passive touchmove can stop that.
    const onTouchMove = (event: TouchEvent) => {
      if (gesture.current?.kind === 'slide' && event.cancelable) event.preventDefault()
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('blur', cancel)
    element?.addEventListener('touchmove', onTouchMove, { passive: false })
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('blur', cancel)
      element?.removeEventListener('touchmove', onTouchMove)
      if (frame.current) cancelAnimationFrame(frame.current)
      if (fade.current) window.clearTimeout(fade.current)
      if (gesture.current?.kind === 'hold') window.clearTimeout(gesture.current.timer)
    }
  }, [cancel])

  const beginSlide = useCallback((g: Gesture, target: EventTarget | null) => {
    const element = latest.current.scroller.current
    const anchor = indexes.current.get(g.held)
    if (!element || anchor === undefined) {
      gesture.current = null
      return
    }
    swallow.current = true
    g.kind = 'slide'
    g.phase = 'active'
    g.anchor = anchor
    if (!g.remove) latest.current.onHold(g.held)
    g.current = g.remove ? g.base : new Set(g.base).add(g.held)
    g.restore = g.current
    if ('vibrate' in navigator) navigator.vibrate(VIBRATE_MS)
    pulse(target)
    element.setPointerCapture(g.pointerId)
    window.getSelection()?.removeAllRanges()
    setActive(true)
  }, [])

  const onPointerDown = (event: PointerEvent<Element>) => {
    const other = gesture.current
    if (other && other.pointerId !== event.pointerId && event.pointerType === 'touch') {
      // A second finger (pinch) ends the hold or the slide.
      cancel()
      gesture.current = null
      return
    }
    swallow.current = false
    gesture.current = null
    const { scroller, selection, canStart, itemOf } = latest.current
    const element = scroller.current
    if (!element) return
    const client = { x: event.clientX, y: event.clientY }
    const common = { pointerId: event.pointerId, startClient: client, client, base: selection, toggle: false, phase: 'pending' as const, current: selection, restore: selection, held: '', anchor: 0, remove: false, timer: 0 }
    if (event.pointerType === 'touch') {
      const held = itemOf(event.target)
      if (held === null) return
      const g: Gesture = { ...common, kind: 'hold', start: client, held, remove: selection.has(held) }
      const target = event.target
      g.timer = window.setTimeout(() => beginSlide(g, target), HOLD_MS)
      gesture.current = g
      return
    }
    if (event.button !== 0 || event.altKey || !canStart(event.target)) return
    const rect = element.getBoundingClientRect()
    if (event.clientX >= rect.left + element.clientWidth) return // the scrollbar
    const start = clampPoint({ x: event.clientX - rect.left, y: event.clientY - rect.top + element.scrollTop }, { width: element.clientWidth, height: latest.current.height })
    // The modifier is read once, here; letting go of the key mid-drag changes nothing.
    gesture.current = { ...common, kind: 'box', start, toggle: event.shiftKey || event.metaKey || event.ctrlKey }
  }

  const onPointerMove = (event: PointerEvent<Element>) => {
    const g = gesture.current
    if (!g || g.pointerId !== event.pointerId || g.phase === 'cancelled') return
    g.client = { x: event.clientX, y: event.clientY }
    if (g.kind === 'hold') {
      if (Math.hypot(g.client.x - g.startClient.x, g.client.y - g.startClient.y) > HOLD_SLOP) {
        window.clearTimeout(g.timer)
        gesture.current = null // the finger scrolls
      }
      return
    }
    if (g.phase === 'pending') {
      if (Math.hypot(g.client.x - g.startClient.x, g.client.y - g.startClient.y) < MARQUEE_SLOP) return
      g.phase = 'active'
      event.currentTarget.setPointerCapture(event.pointerId)
      window.getSelection()?.removeAllRanges()
      if (fade.current) window.clearTimeout(fade.current)
      setFading(false)
      setActive(true)
    }
    update()
    if (!frame.current) frame.current = requestAnimationFrame(tick)
  }

  const onPointerUp = (event: PointerEvent<Element>) => {
    const g = gesture.current
    if (!g || g.pointerId !== event.pointerId) return
    if (g.kind === 'hold') window.clearTimeout(g.timer)
    else if (g.phase === 'active') settle(g, g.current)
    gesture.current = null
  }

  const onPointerCancel = () => {
    cancel()
    gesture.current = null
  }

  /** True once after a gesture: the click that follows it must not count as a click on an item or on empty space (R-086). */
  const consumeClick = () => {
    const was = swallow.current
    swallow.current = false
    return was
  }

  return { box, fading, active, settled, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, consumeClick }
}
