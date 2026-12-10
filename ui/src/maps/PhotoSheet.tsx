import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { useI18n } from '../i18n/useI18n'

export type Snap = 0 | 1 | 2
const SNAP_KEYS = ['split.snap_collapsed', 'split.snap_half', 'split.snap_full'] as const
const COLLAPSED = 112
const COLLAPSED_SELECTING = 204
const HALF = 0.52
/** A flick faster than this many px per ms goes to the next snap in its direction. */
const FLICK = 0.5
const DRAG_PX = 4

/** The height of the sheet at a snap, in a content area of `total` px. */
export const snapHeight = (snap: Snap, total: number, selecting: boolean): number => (snap === 0 ? (selecting ? COLLAPSED_SELECTING : COLLAPSED) : snap === 1 ? Math.round(total * HALF) : total)

/** The snap a release at `height` goes to: the nearest one, or with a flick (`velocity` is the finger's, px per ms, negative is up) the next one in its direction. */
export function nearestSnap(height: number, velocity: number, total: number, selecting: boolean): Snap {
  const heights = [0, 1, 2].map((s) => snapHeight(s as Snap, total, selecting))
  if (velocity < -FLICK) {
    const up = heights.findIndex((h) => h > height + 1)
    return (up < 0 ? 2 : up) as Snap
  }
  if (velocity > FLICK) {
    const down = heights.findLastIndex((h) => h < height - 1)
    return (down < 0 ? 0 : down) as Snap
  }
  return heights.reduce((best, h, i) => (Math.abs(h - height) < Math.abs(heights[best] - height) ? i : best), 0) as Snap
}

interface Props {
  snap: Snap
  onSnap: (snap: Snap) => void
  total: number
  selecting: boolean
  /** The header row: it is part of the drag handle, and a tap on its count toggles Half and Full. */
  header: ReactNode
  children: ReactNode
}

/** The phone's photo sheet: three snaps, drag handle, and a slider for people who do not drag (design/photos-map-spec.md section 13.7). */
export function PhotoSheet({ snap, onSnap, total, selecting, header, children }: Props) {
  const { t } = useI18n()
  const [drag, setDrag] = useState<number | null>(null)
  const gesture = useRef<{ y: number; height: number; last: { y: number; t: number }; velocity: number; moved: boolean } | null>(null)
  const swallow = useRef(false)
  const height = drag ?? snapHeight(snap, total, selecting)

  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    swallow.current = false
    gesture.current = { y: event.clientY, height, last: { y: event.clientY, t: event.timeStamp }, velocity: 0, moved: false }
  }
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current
    if (!g) return
    if (!g.moved) {
      if (Math.abs(event.clientY - g.y) < DRAG_PX) return
      g.moved = true
      event.currentTarget.setPointerCapture(event.pointerId)
    }
    const dt = event.timeStamp - g.last.t
    if (dt > 0) g.velocity = (event.clientY - g.last.y) / dt
    g.last = { y: event.clientY, t: event.timeStamp }
    setDrag(Math.max(snapHeight(0, total, selecting), Math.min(total, g.height - (event.clientY - g.y))))
  }
  const up = (event: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current
    gesture.current = null
    if (!g?.moved) return
    swallow.current = true
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    onSnap(nearestSnap(drag ?? g.height, g.velocity, total, selecting))
    setDrag(null)
  }

  const key = (event: KeyboardEvent) => {
    if (event.key === 'ArrowUp') onSnap(Math.min(2, snap + 1) as Snap)
    else if (event.key === 'ArrowDown') onSnap(Math.max(0, snap - 1) as Snap)
    else if (event.key === 'Enter' || event.key === ' ') onSnap(((snap + 1) % 3) as Snap)
    else return
    event.preventDefault()
  }

  return (
    <section className={`sp-sheet${drag === null ? '' : ' dragging'}${snap === 2 && drag === null ? ' full' : ''}`} style={{ height }} aria-label={t('split.grabber')}>
      <div className="sp-handle" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => (gesture.current = null)} onClickCapture={(event) => swallow.current && (swallow.current = false, event.stopPropagation(), event.preventDefault())}>
        <div className="sp-grab" role="slider" tabIndex={0} aria-label={t('split.grabber')} aria-orientation="vertical" aria-valuemin={0} aria-valuemax={2} aria-valuenow={snap} aria-valuetext={t(SNAP_KEYS[snap])} onKeyDown={key} onClick={() => onSnap(((snap + 1) % 3) as Snap)}>
          <span aria-hidden="true" />
        </div>
        {header}
      </div>
      <div className="sp-sheet-body">{children}</div>
    </section>
  )
}
