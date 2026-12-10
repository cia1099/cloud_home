import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'
import { thumbnailUrl } from '../api/files'
import type { Photo } from '../api/photos'
import { Icon } from '../components/Icon'
import { applyMarquee, boxOf, clampPoint, edgeSpeed, MARQUEE_SLOP, sameSet, type Box, type Point } from '../files/marquee'
import { INTL_TAGS } from '../i18n/locale'
import { useI18n } from '../i18n/useI18n'
import type { PickMode } from '../photos/Gallery'
import { groupLabel, localDateKey } from '../photos/timeline'
import { buildAreaLayout, locate, rowWindow, stepFrom, tilesTouching, type AreaEntry } from './areaLayout'

const GAP = { phone: 2, other: 3 }
const HEADER = 44
const MIN_TILE = 100
const BUFFER_PX = 400
const LONG_PRESS_MS = 450
const LONG_PRESS_SLOP = 8
const THUMB = 256

export interface AreaGridProps {
  /** The photos of the area, newest first. */
  entries: readonly AreaEntry[]
  /** The photo details that have arrived (a tile shows without them). */
  items: ReadonlyMap<string, Photo>
  selection: ReadonlySet<string>
  /** Something is selected, or the person pressed Select: ticks show on every tile. */
  selecting: boolean
  /** The photos of the open place: a ring and a pin glyph. */
  highlight: ReadonlySet<string>
  /** The photos of the pin or tile the pointer is on: a lighter ring. */
  hot: ReadonlySet<string>
  /** Scrolls this photo to the middle of the grid, each time `n` changes. */
  reveal: { id: string; n: number } | null
  phone: boolean
  onVisible: (lastIndex: number) => void
  onOpen: (id: string) => void
  onPick: (id: string, mode: PickMode) => void
  onBegin: (id: string) => void
  /** The selection while a drag box runs (the whole new set). */
  onBox: (next: ReadonlySet<string>) => void
  onHot: (ids: ReadonlySet<string>) => void
  onEmptyClick: () => void
  onSelectArea: () => void
  onDelete: () => void
}

interface TileProps {
  id: string
  x: number
  y: number
  size: number
  photo: Photo | undefined
  label: string
  selected: boolean
  hot: boolean
  lit: boolean
  focusable: boolean
  heic: string
  pinLabel: string
  selectLabel: string
}

const imageRef = (img: HTMLImageElement | null) => {
  if (img?.complete) img.classList.add(img.naturalWidth > 0 ? 'in' : 'bad')
}

const Tile = memo(function Tile({ id, x, y, size, photo, label, selected, hot, lit, focusable, heic, pinLabel, selectLabel }: TileProps) {
  const unknown = photo !== undefined && photo.width === null
  const cls = ['ag-t', selected ? 'on' : '', hot ? 'hot' : '', lit ? 'lit' : '', unknown ? 'heic' : ''].filter(Boolean).join(' ')
  return (
    <div role="option" aria-selected={selected} aria-label={label} tabIndex={focusable ? 0 : -1} data-id={id} className={cls} style={{ left: x, top: y, width: size, height: size }}>
      {unknown ? (
        <>
          <Icon name="image" size={22} />
          <span>{heic}</span>
        </>
      ) : (
        <img ref={imageRef} src={thumbnailUrl(id, THUMB)} alt="" draggable={false} onLoad={(event) => event.currentTarget.classList.add('in')} onError={(event) => event.currentTarget.classList.add('bad')} />
      )}
      {photo?.favorite && <Icon name="heart" size={16} className="fv" />}
      {lit && (
        <span className="ag-pin" role="img" aria-label={pinLabel}>
          <Icon name="pin" size={12} />
        </span>
      )}
      <button type="button" className="tk" tabIndex={-1} aria-label={selectLabel}>
        <Icon name="check" size={14} />
      </button>
    </div>
  )
})

interface Gesture {
  pointerId: number
  start: Point
  startClient: Point
  client: Point
  base: ReadonlySet<string>
  toggle: boolean
  phase: 'pending' | 'active' | 'cancelled'
  current: ReadonlySet<string>
}

/**
 * The photos of the visible map area: day sections of square tiles, newest first, virtualized by rows
 * (design/photos-map-spec.md section 13.2). The selection, the lit photos and the drag box live in the parent and the grid.
 */
export function AreaGrid({ entries, items, selection, selecting, highlight, hot, reveal, phone, onVisible, onOpen, onPick, onBegin, onBox, onHot, onEmptyClick, onSelectArea, onDelete }: AreaGridProps) {
  const { t, locale } = useI18n()
  const scroller = useRef<HTMLDivElement>(null)
  const [view, setView] = useState({ top: 0, height: 600, width: 400 })
  const [focusId, setFocusId] = useState<string | null>(null)
  const [box, setBox] = useState<Box | null>(null)
  const gesture = useRef<Gesture | null>(null)
  const swallow = useRef(false)
  const frame = useRef(0)
  const press = useRef<{ timer: number; x: number; y: number } | null>(null)
  const hovered = useRef<string | null>(null)

  const gap = phone ? GAP.phone : GAP.other
  const layout = useMemo(() => buildAreaLayout(entries, view.width, { minTile: MIN_TILE, columns: phone ? 3 : undefined, gap, header: HEADER }), [entries, view.width, phone, gap])
  const order = useMemo(() => entries.map((e) => e.id), [entries])
  const indexOf = useMemo(() => new Map(order.map((id, i) => [id, i])), [order])
  const tag = INTL_TAGS[locale]
  const [today] = useState(() => localDateKey(new Date()))
  const anchorId = useRef<string | null>(null)

  useEffect(() => {
    const element = scroller.current
    if (!element) return
    const measure = () => setView((v) => ({ ...v, height: element.clientHeight, width: element.clientWidth }))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const { first, end } = rowWindow(layout, view.top - BUFFER_PX, view.top + view.height + BUFFER_PX)

  // The first photo on screen stays first when the area changes and it is still there; otherwise the grid goes back to the top.
  const lastLayout = useRef(layout)
  useLayoutEffect(() => {
    const element = scroller.current
    const previous = lastLayout.current
    lastLayout.current = layout
    if (!element || previous === layout) return
    const keep = anchorId.current ? locate(layout, anchorId.current) : null
    const before = anchorId.current ? locate(previous, anchorId.current) : null
    element.scrollTop = keep && before && previous.tile === layout.tile ? Math.max(0, keep.y - (before.y - element.scrollTop)) : keep ? Math.max(0, keep.y) : 0
  }, [layout])

  useEffect(() => {
    let last = -1
    for (let r = first; r < end; r++) {
      const row = layout.rows[r]
      if (row.kind === 'tiles') last = Math.max(last, indexOf.get(row.ids[row.ids.length - 1]) ?? -1)
    }
    if (last >= 0) onVisible(last)
  }, [layout, first, end, indexOf, onVisible])

  const onScroll = () => {
    const element = scroller.current
    if (!element) return
    setView((v) => ({ ...v, top: element.scrollTop }))
    const top = layout.rows.find((row) => row.kind === 'tiles' && row.y + row.h > element.scrollTop)
    anchorId.current = top?.kind === 'tiles' ? top.ids[0] : null
  }

  useEffect(() => {
    if (!reveal) return
    const element = scroller.current
    const at = locate(layout, reveal.id)
    if (!element || !at) return
    const top = Math.max(0, Math.min(layout.height - element.clientHeight, at.y + layout.tile / 2 - element.clientHeight / 2))
    element.scrollTo({ top, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    // Only a new request scrolls; the layout may change under it without scrolling again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reveal?.n])

  // The day header that sticks to the top: the last header at or above the scroll position.
  const sticky = useMemo(() => {
    let current: (typeof layout.rows)[number] | null = null
    for (const row of layout.rows) {
      if (row.kind === 'header' && row.y < view.top) current = row
      else if (row.y >= view.top) break
    }
    return current?.kind === 'header' ? current : null
  }, [layout, view.top])
  const dayText = useMemo(() => (day: string) => groupLabel(day, 'days', tag, today), [tag, today])
  const count = useMemo(() => new Intl.NumberFormat(tag), [tag])

  const idAt = (target: EventTarget | null): string | null => (target as Element | null)?.closest<HTMLElement>('.ag-t')?.dataset.id ?? null

  const content = (client: Point): Point => {
    const element = scroller.current as HTMLDivElement
    const rect = element.getBoundingClientRect()
    return clampPoint({ x: client.x - rect.left, y: client.y - rect.top + element.scrollTop }, { width: element.clientWidth, height: layout.height })
  }

  const update = () => {
    const g = gesture.current
    if (g?.phase !== 'active') return
    const area = boxOf(g.start, content(g.client))
    setBox(area)
    const next = applyMarquee(g.base, tilesTouching(layout, area), g.toggle)
    if (sameSet(next, g.current)) return
    g.current = next
    onBox(next)
  }
  const tick = function step() {
    frame.current = 0
    const g = gesture.current
    const element = scroller.current
    if (g?.phase !== 'active' || !element) return
    const rect = element.getBoundingClientRect()
    const delta = edgeSpeed(g.client.y, rect.top, rect.bottom)
    if (delta === 0) return
    const before = element.scrollTop
    element.scrollTop = before + delta
    if (element.scrollTop === before) return
    update()
    frame.current = requestAnimationFrame(step)
  }
  const finish = (restore: boolean) => {
    const g = gesture.current
    if (frame.current) cancelAnimationFrame(frame.current)
    frame.current = 0
    if (g?.phase === 'active') {
      swallow.current = true
      if (restore && !sameSet(g.current, g.base)) onBox(g.base)
      if (scroller.current?.hasPointerCapture(g.pointerId)) scroller.current.releasePointerCapture(g.pointerId)
      g.phase = 'cancelled'
    }
    setBox(null)
    gesture.current = null
  }
  const finishRef = useRef(finish)
  useEffect(() => {
    finishRef.current = finish
  })
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || gesture.current?.phase !== 'active') return
      event.preventDefault()
      event.stopPropagation() // the first Esc only cancels the drag
      finishRef.current(true)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const clearPress = () => {
    if (press.current) window.clearTimeout(press.current.timer)
    press.current = null
  }

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    swallow.current = false
    gesture.current = null
    const element = event.currentTarget
    if (event.pointerType === 'touch') {
      const id = idAt(event.target)
      if (!id) return
      press.current = {
        x: event.clientX,
        y: event.clientY,
        timer: window.setTimeout(() => {
          swallow.current = true
          press.current = null
          onBegin(id)
        }, LONG_PRESS_MS),
      }
      return
    }
    if (event.button !== 0 || event.clientX >= element.getBoundingClientRect().left + element.clientWidth) return
    const client = { x: event.clientX, y: event.clientY }
    gesture.current = { pointerId: event.pointerId, start: content({ x: event.clientX, y: event.clientY }), startClient: client, client, base: selection, toggle: event.shiftKey || event.metaKey || event.ctrlKey, phase: 'pending', current: selection }
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (press.current && Math.hypot(event.clientX - press.current.x, event.clientY - press.current.y) > LONG_PRESS_SLOP) clearPress()
    const g = gesture.current
    if (!g || g.pointerId !== event.pointerId || g.phase === 'cancelled') return
    const client = { x: event.clientX, y: event.clientY }
    if (g.phase === 'pending') {
      if (Math.hypot(client.x - g.startClient.x, client.y - g.startClient.y) < MARQUEE_SLOP) return
      g.phase = 'active'
      event.currentTarget.setPointerCapture(event.pointerId)
      window.getSelection()?.removeAllRanges()
    }
    g.client = client
    update()
    if (!frame.current) frame.current = requestAnimationFrame(tick)
  }
  const onPointerUp = () => {
    clearPress()
    const g = gesture.current
    if (g?.phase === 'active') finish(false)
    else gesture.current = null
  }

  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    if (swallow.current) {
      swallow.current = false
      return
    }
    const id = idAt(event.target)
    if (!id) {
      onEmptyClick()
      return
    }
    setFocusId(id)
    if ((event.target as Element).closest('.tk')) onPick(id, event.shiftKey ? 'range' : 'toggle')
    else if (event.shiftKey) onPick(id, 'range')
    else if (event.metaKey || event.ctrlKey || selecting) onPick(id, 'toggle')
    else onOpen(id)
  }

  const light = (id: string | null) => {
    if (hovered.current === id) return
    hovered.current = id
    onHot(id ? new Set([id]) : new Set())
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const id = idAt(event.target)
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
      event.preventDefault()
      onSelectArea()
    } else if (event.key === 'Delete' && selection.size > 0) onDelete()
    else if (id && event.key === 'Enter') onOpen(id)
    else if (id && event.key === ' ') {
      event.preventDefault()
      onPick(id, 'toggle')
    } else if (id && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
      event.preventDefault()
      const next = stepFrom(layout, order, id, event.key)
      if (!next) return
      setFocusId(next)
      if (event.shiftKey) onPick(next, 'range')
      const at = locate(layout, next)
      const element = scroller.current
      if (at && element) {
        if (at.y < element.scrollTop) element.scrollTop = at.y
        else if (at.y + layout.tile > element.scrollTop + element.clientHeight) element.scrollTop = at.y + layout.tile - element.clientHeight
      }
      requestAnimationFrame(() => scroller.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(next)}"]`)?.focus({ preventScroll: true }))
    }
  }

  const stop = focusId && indexOf.has(focusId) ? focusId : order[0]
  const rows = layout.rows.slice(first, end)
  return (
    <div className={`ag${selecting ? ' sel-mode' : ''}`}>
      {sticky && (
        <div className="ag-hdr stick" aria-hidden="true">
          <span className="t">{dayText(sticky.day)}</span>
          <span className="c">{count.format(sticky.count)}</span>
        </div>
      )}
      <div
        ref={scroller}
        className={`ag-scroll${box ? ' marqueeing' : ''}`}
        role="listbox"
        aria-multiselectable="true"
        aria-label={t('split.grid_label')}
        onScroll={onScroll}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          clearPress()
          finish(true)
        }}
        onClick={onClick}
        onKeyDown={onKeyDown}
        onPointerOver={(event) => light(idAt(event.target))}
        onPointerLeave={() => light(null)}
        onFocus={(event) => light(idAt(event.target))}
        onBlur={() => light(null)}
      >
        <div key={`${order.length}:${order[0]}:${order[order.length - 1]}`} className="ag-canvas" style={{ height: layout.height }}>
          {rows.map((row) =>
            row.kind === 'header' ? (
              <div key={`h${row.day}`} role="presentation" className="ag-hdr" style={{ top: row.y, height: row.h }}>
                <span className="t">{dayText(row.day)}</span>
                <span className="c">{count.format(row.count)}</span>
              </div>
            ) : (
              row.ids.map((id, col) => {
                const photo = items.get(id)
                return (
                  <Tile
                    key={id}
                    id={id}
                    x={layout.gap + col * (layout.tile + layout.gap)}
                    y={row.y}
                    size={layout.tile}
                    photo={photo}
                    label={`${t('split.photo_n', { i: (indexOf.get(id) ?? 0) + 1 })}, ${dayText(entries[indexOf.get(id) ?? 0].day)}`}
                    selected={selection.has(id)}
                    hot={hot.has(id)}
                    lit={highlight.has(id)}
                    focusable={id === stop}
                    heic={t('photos.heic')}
                    pinLabel={t('split.at_place')}
                    selectLabel={t('photos.select_photo', { name: photo?.name ?? t('split.photo_n', { i: (indexOf.get(id) ?? 0) + 1 }) })}
                  />
                )
              })
            ),
          )}
          {box && <div className="marquee" style={{ left: box.left, top: box.top, width: box.right - box.left, height: box.bottom - box.top }} />}
        </div>
      </div>
    </div>
  )
}
