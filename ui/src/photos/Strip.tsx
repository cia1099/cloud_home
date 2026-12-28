import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { thumbnailUrl } from '../api/files'
import type { Photo } from '../api/photos'
import { Icon } from '../components/Icon'
import { INTL_TAGS } from '../i18n/locale'
import { useI18n } from '../i18n/useI18n'
import { slotWindow, type Mark, type Slots } from './stripSlots'

const GAP = 8
/** Days are asked for this long after scrolling stops: the ones flown past are not. */
const SETTLE_MS = 150
/** The duration of --d2. */
const GLIDE_MS = 350
const FADE = '24px'

interface Props {
  slots: Slots
  /** The open photo. */
  current: Photo
  /** The side of a small picture, which the viewer's layout decides. */
  size: number
  online: boolean
  /** Out of reach while the info sheet lies over it. */
  inert: boolean
  onGo: (photo: Photo) => void
  /** The buckets whose photos the strip shows. */
  onNeed: (buckets: readonly string[]) => void
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * The row of small pictures under the open photo: the photos of the view it was opened from, in that view's order
 * (design/photos-spec.md 8.1). Every photo has its slot from the start; only the ones near the view are in the page.
 */
export function Strip({ slots, current, size, online, inert, onGo, onNeed }: Props) {
  const { t, locale } = useI18n()
  const pitch = size + GAP
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const [range, setRange] = useState<readonly [number, number]>([0, 0])
  const index = slots.indexOf(current)
  const date = useMemo(() => new Intl.DateTimeFormat(INTL_TAGS[locale], { dateStyle: 'long', timeZone: 'UTC' }), [locale])

  const state = useRef({ slots, index, pitch, onNeed })
  useLayoutEffect(() => {
    state.current = { slots, index, pitch, onNeed }
  })
  /** A slot and where on the screen it is, to keep it there when photos arrive or leave before it. */
  const held = useRef<{ mark: Mark; x: number } | null>(null)
  const glide = useRef({ frame: 0, from: 0, to: 0 })
  const settle = useRef<number | undefined>(undefined)
  const touching = useRef(false)
  const owed = useRef(false)
  const focused = useRef(false)

  const need = useCallback(() => {
    const element = scroller.current
    if (!element || !track.current) return
    const { slots: now, pitch: step, onNeed: ask } = state.current
    ask(now.buckets(...slotWindow(element.scrollLeft - track.current.offsetLeft, element.clientWidth, step, now.total)))
  }, [])

  /** Follows the scroll position: the slots in the page, the faded sides and the slot to hold still. */
  const follow = useCallback(() => {
    const element = scroller.current
    if (!element || !track.current) return
    const { slots: now, index: at, pitch: step } = state.current
    const start = track.current.offsetLeft
    const left = element.scrollLeft
    const width = element.clientWidth
    const next = slotWindow(left - start, width, step, now.total)
    setRange((prev) => (prev[0] === next[0] && prev[1] === next[1] ? prev : next))
    element.style.setProperty('--fl', left > 1 ? FADE : '0px')
    element.style.setProperty('--fr', left < element.scrollWidth - width - 1 ? FADE : '0px')
    const x = (slot: number) => start + slot * step - left
    const seen = at >= 0 && x(at) > -step && x(at) < width ? at : Math.min(now.total - 1, Math.max(0, Math.floor((left - start + width / 2) / step)))
    held.current = { mark: now.mark(seen), x: x(seen) }
  }, [])

  const stop = useCallback(() => {
    cancelAnimationFrame(glide.current.frame)
    glide.current.frame = 0
  }, [])

  /** The scroll position that has the open photo in the middle, as far as the ends allow; null without a strip. */
  const goal = useCallback(() => {
    const element = scroller.current
    const { index: at, pitch: step } = state.current
    if (!element || !track.current || at < 0) return null
    const width = element.clientWidth
    return Math.max(0, Math.min(element.scrollWidth - width, track.current.offsetLeft + at * step + (step - GAP) / 2 - width / 2))
  }, [])

  /** Brings the open photo to the middle, as far as the ends allow; glides when that is at most one width away. */
  const centre = useCallback(
    (jump: boolean) => {
      const element = scroller.current
      const to = goal()
      if (!element || to === null) return
      stop()
      const width = element.clientWidth
      const from = element.scrollLeft
      if (jump || reducedMotion() || Math.abs(to - from) > width) {
        element.scrollLeft = to
        follow()
        return
      }
      const motion = glide.current
      motion.from = from
      motion.to = to
      let begun: number | null = null
      const frame = (now: number) => {
        begun ??= now
        const k = Math.min(1, (now - begun) / GLIDE_MS)
        element.scrollLeft = motion.from + (motion.to - motion.from) * (1 - (1 - k) ** 3)
        motion.frame = k < 1 ? requestAnimationFrame(frame) : 0
      }
      motion.frame = requestAnimationFrame(frame)
    },
    [goal, follow, stop],
  )

  // Photos arrived or left before the ones in view: the view moves with them. When one left, a strip that is on its
  // way to the open photo, or less than a slot off it, centres it at once, or it would rest a few pixels off.
  const laid = useRef(slots)
  useLayoutEffect(() => {
    const element = scroller.current
    const mark = held.current
    if (laid.current === slots || !element || !track.current) return
    const fewer = slots.total < laid.current.total
    laid.current = slots
    const at = mark ? slots.find(mark.mark) : -1
    if (mark && at >= 0) {
      const before = element.scrollLeft
      element.scrollLeft = track.current.offsetLeft + at * pitch - mark.x
      const moved = element.scrollLeft - before
      glide.current.from += moved
      glide.current.to += moved
    }
    const to = goal()
    if (fewer && !touching.current && to !== null && (glide.current.frame !== 0 || Math.abs(to - element.scrollLeft) <= pitch)) centre(true)
    follow()
    if (settle.current === undefined) need()
  }, [slots, pitch, follow, need, goal, centre])

  // Another photo is open: show it. In place before the first frame, later when a finger on the strip has lifted.
  const shown = useRef<string | null>(null)
  useLayoutEffect(() => {
    const first = shown.current === null
    if (index < 0 || shown.current === current.id) return
    shown.current = current.id
    if (touching.current) owed.current = true
    else centre(first)
    follow()
    need()
    // Focus that is in the strip stays with the open photo.
    const active = document.activeElement
    if (focused.current && (active === document.body || scroller.current?.contains(active))) scroller.current?.querySelector<HTMLElement>('[aria-current="true"]')?.focus({ preventScroll: true })
  }, [current.id, index, centre, follow, need])

  // A new width (window, info panel) or picture size: centre again at once.
  useLayoutEffect(() => {
    const element = scroller.current
    if (!element) return
    let width = element.clientWidth
    centre(true)
    const observer = new ResizeObserver(() => {
      if (element.clientWidth === width) return
      width = element.clientWidth
      centre(true)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [size, centre])

  useEffect(() => {
    const element = scroller.current
    if (!element) return
    const onScroll = () => {
      follow()
      window.clearTimeout(settle.current)
      settle.current = window.setTimeout(() => {
        settle.current = undefined
        need()
      }, SETTLE_MS)
    }
    // A mouse wheel turns sideways here; it never reaches the photo.
    const onWheel = (event: WheelEvent) => {
      stop()
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX) || event.ctrlKey) return
      event.preventDefault()
      element.scrollLeft += event.deltaY * (event.deltaMode ? 16 : 1)
    }
    const onTouchStart = () => {
      touching.current = true
      stop()
    }
    const onTouchEnd = (event: TouchEvent) => {
      if (event.touches.length > 0) return
      touching.current = false
      if (owed.current) centre(false)
      owed.current = false
    }
    element.addEventListener('scroll', onScroll, { passive: true })
    element.addEventListener('wheel', onWheel, { passive: false })
    element.addEventListener('pointerdown', stop)
    element.addEventListener('touchstart', onTouchStart, { passive: true })
    element.addEventListener('touchend', onTouchEnd)
    element.addEventListener('touchcancel', onTouchEnd)
    return () => {
      stop()
      window.clearTimeout(settle.current)
      settle.current = undefined
      element.removeEventListener('scroll', onScroll)
      element.removeEventListener('wheel', onWheel)
      element.removeEventListener('pointerdown', stop)
      element.removeEventListener('touchstart', onTouchStart)
      element.removeEventListener('touchend', onTouchEnd)
      element.removeEventListener('touchcancel', onTouchEnd)
    }
  }, [follow, need, stop, centre])

  // The open photo is always in the page, also when scrolled far away: it is where Tab goes.
  const visible: number[] = []
  if (index >= 0 && index < range[0]) visible.push(index)
  for (let i = range[0]; i < Math.min(range[1], slots.total); i++) visible.push(i)
  if (index >= range[1]) visible.push(index)

  return (
    <div
      ref={scroller}
      className="lbs"
      role="list"
      aria-label={t('lb.strip')}
      inert={inert}
      onFocus={() => (focused.current = true)}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) focused.current = false
      }}
    >
      <div className="lbs-rail" style={{ '--pic': `${size}px` } as CSSProperties}>
        <div ref={track} className="lbs-track" style={{ width: slots.total * pitch - GAP }}>
          {visible.map((i) => {
            const photo = i === index ? current : slots.at(i)
            const style = { left: i * pitch }
            if (!photo) return <span key={`slot-${i}`} className="lbs-item off" style={style} aria-hidden="true" />
            return (
              <div key={photo.id} className="lbs-item" style={style} role="listitem" aria-posinset={i + 1} aria-setsize={slots.total}>
                <button
                  type="button"
                  tabIndex={i === index ? 0 : -1}
                  aria-current={i === index ? 'true' : undefined}
                  aria-label={t('lb.strip_item', { name: photo.name, date: date.format(Date.parse(photo.taken_at)) })}
                  onFocus={(event) => {
                    if (event.currentTarget.matches(':focus-visible') && !glide.current.frame) centre(false)
                  }}
                  onClick={(event) => {
                    event.currentTarget.focus({ preventScroll: true }) // Safari does not focus a clicked button
                    if (i === index) centre(false)
                    else onGo(photo)
                  }}
                >
                  <Picture photo={photo} online={online} />
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/** The small picture; a glyph for a photo the box cannot draw or did not give. */
function Picture({ photo, online }: { photo: Photo; online: boolean }) {
  const [loaded, setLoaded] = useState(false)
  // Whether the box was reachable when the picture failed: one that failed offline is tried again.
  const [failed, setFailed] = useState<boolean | null>(null)
  if (photo.width === null || failed === true || (failed === false && !online)) return <Icon name="image" size={22} />
  return <img className={loaded ? 'in' : undefined} src={thumbnailUrl(photo.id, 256)} alt="" decoding="async" draggable={false} onLoad={() => setLoaded(true)} onError={() => setFailed(online)} />
}
