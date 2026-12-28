import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useI18n } from '../i18n/useI18n'
import { groupAt, type Layout, type Zoom } from './layout'
import { fractionAt, markPosition, placeMarks, scrubMarks } from './scrub'
import { countryName, type Section } from './sections'
import { monthYear, groupLabel } from './timeline'

const SHOW_MS = 1400
const ANNOUNCE_MS = 300
/** A year label nearer to the thumb than this is hidden. */
const LABEL_CLEAR = 14

interface Props {
  layout: Layout
  zoom: Zoom
  /** The scrolling element of the gallery. */
  scroller: HTMLDivElement
  viewport: number
  tag: string
  /** By Place: the section behind each group of the layout; the rail then has one stop per country. */
  sections: readonly Section[] | null
}

/** Timeline rail at the end edge: year labels, month dots, a thumb that follows the scroll position and a bubble while dragging. */
export function Scrubber({ layout, zoom, scroller, viewport, tag, sections }: Props) {
  const { t } = useI18n()
  const rail = useRef<HTMLDivElement>(null)
  const thumb = useRef<HTMLDivElement>(null)
  const [railH, setRailH] = useState(0)
  const [drag, setDrag] = useState<{ pos: number; text: string } | null>(null)
  // What assistive technology hears: updated 300 ms after the last scroll, not on every pixel.
  const [announce, setAnnounce] = useState({ text: '', percent: 0 })
  const hideTimer = useRef<number | undefined>(undefined)
  const speakTimer = useRef<number | undefined>(undefined)
  const dragging = useRef(false)

  const total = layout.height
  const span = Math.max(1, total - viewport)

  useEffect(() => {
    const element = rail.current
    if (!element) return
    const measure = () => setRailH(element.clientHeight)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const marks = useMemo(() => {
    if (!sections) return scrubMarks(layout.groups, total, viewport, railH, zoom)
    const bands = layout.groups.flatMap((group, i) => {
      const section = sections[i]
      return section?.kind === 'country' ? [{ code: section.country, y: group.y }] : []
    })
    return placeMarks(bands, total, viewport, railH)
  }, [layout.groups, sections, total, viewport, railH, zoom])
  const textAt = useCallback(
    (top: number) => {
      const at = groupAt(layout, top)
      const group = layout.groups[at]
      if (!group) return ''
      const section = sections?.[at]
      if (section) return section.kind === 'none' ? t('pl.no_location') : countryName(section.country, tag)
      return zoom === 'years' ? groupLabel(group.date.slice(0, 4), 'years', tag, '') : monthYear(group.date, tag)
    },
    [layout, zoom, tag, sections, t],
  )

  // The thumb follows the scroll position without re-rendering; the rail shows for a moment after any scroll.
  useEffect(() => {
    const place = () => {
      const at = markPosition(scroller.scrollTop, total, viewport, railH)
      if (thumb.current) thumb.current.style.top = `${at}px`
      // A label half under the thumb would read as another year.
      rail.current?.querySelectorAll<HTMLElement>('.lab').forEach((label) => (label.style.visibility = Math.abs(parseFloat(label.style.top) - at) < LABEL_CLEAR ? 'hidden' : ''))
    }
    const onScroll = () => {
      place()
      rail.current?.classList.add('show')
      window.clearTimeout(hideTimer.current)
      hideTimer.current = window.setTimeout(() => rail.current?.classList.remove('show'), SHOW_MS)
      window.clearTimeout(speakTimer.current)
      speakTimer.current = window.setTimeout(() => setAnnounce({ text: textAt(scroller.scrollTop), percent: Math.round((scroller.scrollTop / span) * 100) }), ANNOUNCE_MS)
    }
    place()
    scroller.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      scroller.removeEventListener('scroll', onScroll)
      window.clearTimeout(hideTimer.current)
      window.clearTimeout(speakTimer.current)
    }
  }, [scroller, total, viewport, railH, span, textAt, marks])

  const jump = (clientY: number) => {
    const box = rail.current?.getBoundingClientRect()
    if (!box) return
    const top = fractionAt(clientY - box.top, railH) * span
    scroller.scrollTop = top
    setDrag({ pos: markPosition(top, total, viewport, railH), text: textAt(top) })
  }

  const onPointerDown = (event: PointerEvent) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    dragging.current = true
    jump(event.clientY)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowUp: -0.04, ArrowDown: 0.04, PageUp: -0.12, PageDown: 0.12 }[event.key]
    if (step !== undefined) scroller.scrollTop += step * span
    else if (event.key === 'Home') scroller.scrollTop = 0
    else if (event.key === 'End') scroller.scrollTop = span
    else return
    event.preventDefault()
  }

  if (total <= viewport + 1) return null
  return (
    <div
      ref={rail}
      className={drag ? 'scrub drag' : 'scrub'}
      role="slider"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={t('photos.timeline')}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={announce.percent}
      aria-valuetext={announce.text}
      onPointerDown={onPointerDown}
      onPointerMove={(event) => dragging.current && jump(event.clientY)}
      onPointerUp={() => {
        dragging.current = false
        setDrag(null)
      }}
      onPointerCancel={() => {
        dragging.current = false
        setDrag(null)
      }}
      onKeyDown={onKeyDown}
    >
      {marks.dots.map((pos) => (
        <i key={pos} className="mdot" style={{ top: pos }} />
      ))}
      {marks.labels.map((label) => (
        <span key={label.text} className="lab" aria-hidden="true" style={{ top: label.pos }}>
          {label.text}
        </span>
      ))}
      <div ref={thumb} className="thumb" />
      {drag && (
        <div className="bubble" aria-hidden="true" style={{ top: drag.pos }}>
          {drag.text}
        </div>
      )}
    </div>
  )
}
