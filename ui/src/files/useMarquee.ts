import { useCallback, useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { PLACEHOLDER_ID } from './dnd'
import { applyMarquee, boxOf, clampPoint, edgeSpeed, MARQUEE_SLOP, sameSet, tilesIn, type Box, type GridLayout, type Point } from './marquee'

/** The rectangle stays this long after release so it can fade out (--d1). */
const FADE_MS = 180

interface Gesture {
  pointerId: number
  start: Point
  startClient: Point
  client: Point
  layout: GridLayout
  base: ReadonlySet<string>
  toggle: boolean
  phase: 'pending' | 'active' | 'cancelled'
  current: ReadonlySet<string>
}

interface Options {
  scroller: RefObject<HTMLDivElement | null>
  /** Marquee only exists in icon view. */
  enabled: boolean
  ids: readonly string[]
  selection: ReadonlySet<string>
  /** Everything but the grid's own measure, which is read from the DOM at press. */
  grid: Pick<GridLayout, 'columns' | 'top' | 'rowHeight' | 'tileHeight' | 'height'>
  isBlank: (target: EventTarget | null) => boolean
  onSelect: (ids: ReadonlySet<string>) => void
  /** Called once when a drag ends or is cancelled, with the selection size then. */
  onSettled: (count: number) => void
}

/** Drag a selection rectangle over empty space of the icon grid (R-098). The caller forwards its pointer events. */
export function useMarquee(options: Options) {
  const latest = useRef(options)
  useEffect(() => {
    latest.current = options
  })
  const gesture = useRef<Gesture | null>(null)
  const swallow = useRef(false)
  const frame = useRef(0)
  const fade = useRef<number | null>(null)
  const [box, setBox] = useState<Box | null>(null)
  const [fading, setFading] = useState(false)
  const [active, setActive] = useState(false)

  const update = useCallback(() => {
    const g = gesture.current
    const element = latest.current.scroller.current
    if (g?.phase !== 'active' || !element) return
    const rect = element.getBoundingClientRect()
    const here = clampPoint({ x: g.client.x - rect.left, y: g.client.y - rect.top + element.scrollTop }, g.layout)
    const area = boxOf(g.start, here)
    setBox(area)
    const { ids, onSelect } = latest.current
    const hits = tilesIn(area, g.layout, ids.length)
      .map((index) => ids[index])
      .filter((id) => id !== PLACEHOLDER_ID)
    const next = applyMarquee(g.base, hits, g.toggle)
    if (sameSet(next, g.current)) return
    g.current = next
    onSelect(next)
  }, [])

  const tick = useCallback(function step() {
    frame.current = 0
    const g = gesture.current
    const element = latest.current.scroller.current
    if (g?.phase !== 'active' || !element) return
    const rect = element.getBoundingClientRect()
    const delta = edgeSpeed(g.client.y, rect.top, rect.bottom)
    if (delta === 0) return
    const before = element.scrollTop
    element.scrollTop = before + delta
    if (element.scrollTop === before) return // end of the content
    update()
    frame.current = requestAnimationFrame(step)
  }, [update])

  const settle = useCallback((g: Gesture, final: ReadonlySet<string>) => {
    if (frame.current) cancelAnimationFrame(frame.current)
    frame.current = 0
    swallow.current = true
    setActive(false)
    setFading(true)
    fade.current = window.setTimeout(() => {
      setBox(null)
      setFading(false)
    }, FADE_MS)
    latest.current.onSettled(final.size)
    if (g.phase === 'active' && latest.current.scroller.current?.hasPointerCapture(g.pointerId)) latest.current.scroller.current.releasePointerCapture(g.pointerId)
  }, [])

  /** Esc, pointercancel and window blur: back to the selection held at press. */
  const cancel = useCallback(() => {
    const g = gesture.current
    if (g?.phase !== 'active') return
    if (!sameSet(g.current, g.base)) latest.current.onSelect(g.base)
    settle(g, g.base)
    g.phase = 'cancelled'
  }, [settle])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || gesture.current?.phase !== 'active') return
      event.preventDefault()
      event.stopPropagation() // the first Esc only cancels the drag; a second one clears the selection
      cancel()
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('blur', cancel)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('blur', cancel)
      if (frame.current) cancelAnimationFrame(frame.current)
      if (fade.current) window.clearTimeout(fade.current)
    }
  }, [cancel])

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    swallow.current = false
    gesture.current = null
    const { scroller, enabled, isBlank, selection, grid } = latest.current
    const element = scroller.current
    const row = element?.querySelector('.vrow')
    if (!enabled || !element || !row || event.button !== 0 || event.pointerType === 'touch' || !isBlank(event.target)) return
    const rect = element.getBoundingClientRect()
    if (event.clientX >= rect.left + element.clientWidth) return // the scrollbar
    const style = getComputedStyle(row)
    const layout: GridLayout = { ...grid, width: element.clientWidth, padding: parseFloat(style.paddingLeft) || 0, gap: parseFloat(style.columnGap) || 0 }
    const start = clampPoint({ x: event.clientX - rect.left, y: event.clientY - rect.top + element.scrollTop }, layout)
    const client = { x: event.clientX, y: event.clientY }
    // The modifier is read once, here; letting go of the key mid-drag changes nothing.
    gesture.current = { pointerId: event.pointerId, start, startClient: client, client, layout, base: selection, toggle: event.shiftKey || event.metaKey || event.ctrlKey, phase: 'pending', current: selection }
  }

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current
    if (!g || g.pointerId !== event.pointerId || g.phase === 'cancelled') return
    g.client = { x: event.clientX, y: event.clientY }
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

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current
    if (!g || g.pointerId !== event.pointerId) return
    if (g.phase === 'active') settle(g, g.current)
    gesture.current = null
  }

  const onPointerCancel = () => {
    cancel()
    gesture.current = null
  }

  /** True once after a drag: the click that follows it must not count as "click on empty space" (R-086). */
  const consumeClick = () => {
    const was = swallow.current
    swallow.current = false
    return was
  }

  return { box, fading, active, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, consumeClick }
}
