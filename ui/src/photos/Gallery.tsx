import { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode, type Ref } from 'react'
import type { Photo } from '../api/photos'
import { thumbnailUrl } from '../api/files'
import { Icon } from '../components/Icon'
import { MarqueeBox } from '../files/MarqueeBox'
import { useCoarse } from '../files/useCoarse'
import { useDragSelect } from '../files/useDragSelect'
import { INTL_TAGS } from '../i18n/locale'
import { useI18n } from '../i18n/useI18n'
import { anchorAt, buildLayout, groupAt, moveFocus, PADDING, rowWindow, scrollForAnchor, thumbnailSize, tilesTouching, ZOOM_SPECS, type Layout, type Move, type Zoom } from './layout'
import { Scrubber } from './Scrubber'
import { sectionGroups, sectionTitle } from './sections'
import { groupDays, groupInputs, groupLabel, localDateKey } from './timeline'
import { useBreakpoint } from './useBreakpoint'
import type { PhotoStream } from './usePhotoStream'

/** Rows are kept around the viewport: this much above and below, in viewports. */
const BUFFER_ABOVE = 0.75
const BUFFER_BELOW = 0.75
/** Scrolling faster than this many viewports per second starts no thumbnail requests. */
const FAST_VIEWPORTS_PER_S = 3
const FAST_SETTLE_MS = 150
const PINCH_STEP = 0.25
const WHEEL_STEP = 120
const WHEEL_DEBOUNCE_MS = 250

/** How a click changes the selection: replace it, toggle one photo, or extend to a range. */
export type PickMode = 'replace' | 'toggle' | 'range'

export interface GalleryHandle {
  scrollToTop: () => void
  /** Scrolls the photo into the middle of the viewport unless it is already fully visible (when it is loaded). */
  reveal: (id: string) => void
}

export interface GalleryProps {
  ref?: Ref<GalleryHandle>
  stream: PhotoStream
  zoom: Zoom
  /** One group without date headers, in the order of the stream (a manual album). */
  flat?: boolean
  /** The photo shown with a "Cover" chip (an album's cover that is not its first photo). */
  coverId?: string | null
  selection: ReadonlySet<string>
  /** Selection mode: something is selected, or the person pressed Select. */
  selecting: boolean
  /** Photos that just arrived and get a highlight ring. */
  fresh: ReadonlySet<string>
  onOpen: (photo: Photo) => void
  /** A right-click or the menu key on a photo. */
  onMenu: (photo: Photo, anchor: Element | { x: number; y: number }) => void
  onPick: (photo: Photo, mode: PickMode) => void
  /** Touch-and-hold: start selecting with this photo. */
  onBegin: (photo: Photo) => void
  /** The selection while a box or a slide runs, and for Cmd/Ctrl+A (the whole new set). */
  onSelect: (ids: ReadonlySet<string>) => void
  onToggleGroup: (ids: readonly string[]) => void
  /** +1 = closer (towards Days), -1 = further (towards Years). */
  onZoomStep: (step: 1 | -1) => void
  /** A click or tap on empty space (between rows, below the last): clears the selection, the selection mode stays. */
  onEmptyClick: () => void
  /** A box or a slide is running: the count in the bar stays quiet until it ends. */
  onDragging: (active: boolean) => void
  onScrollTop: (top: number) => void
  /** The newest day of the group at the top edge, for the toolbar's range text. */
  onVisibleDate: (date: string | null) => void
  /** The title of the day or place that holds every selected photo (the bar says "24 selected · Thu, Dec 5"), or null. */
  onSelectionGroup: (label: string | null) => void
}

const KEY_MOVES: Record<string, Move> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Home: 'home', End: 'end', PageUp: 'pageup', PageDown: 'pagedown' }

interface TileProps {
  photo: Photo
  x: number
  y: number
  w: number
  h: number
  radius: number
  selected: boolean
  focusable: boolean
  fresh: boolean
  showImage: boolean
  size: number
  label: string
  selectLabel: string
  heic: string
  coverLabel: string | null
}

/** Marks an image as shown or broken without re-rendering the tile (hundreds are live at once). */
const imageRef = (img: HTMLImageElement | null) => {
  if (img?.complete) img.classList.add(img.naturalWidth > 0 ? 'in' : 'bad')
}

const Tile = memo(function Tile({ photo, x, y, w, h, radius, selected, focusable, fresh, showImage, size, label, selectLabel, heic, coverLabel }: TileProps) {
  const unknown = photo.width === null
  return (
    <div
      role="option"
      aria-selected={selected}
      aria-label={label}
      tabIndex={focusable ? 0 : -1}
      data-id={photo.id}
      className={`ph${selected ? ' on' : ''}${fresh ? ' new' : ''}${unknown ? ' heic' : ''}`}
      style={{ left: x, top: y, width: w, height: h, borderRadius: radius }}
    >
      {unknown ? (
        <>
          <Icon name="image" size={22} />
          <span>{heic}</span>
        </>
      ) : (
        showImage && (
          <img
            ref={imageRef}
            src={thumbnailUrl(photo.id, size)}
            alt=""
            draggable={false}
            onLoad={(event) => event.currentTarget.classList.add('in')}
            onError={(event) => event.currentTarget.classList.add('bad')}
          />
        )
      )}
      {coverLabel && <span className="cvr">{coverLabel}</span>}
      {photo.favorite && <Icon name="heart" size={16} className="fv" />}
      {photo.hidden && <Icon name="eyeOff" size={16} className="hd" />}
      <button type="button" className="tk" tabIndex={-1} aria-label={selectLabel}>
        <Icon name="check" size={14} />
      </button>
    </div>
  )
})

interface HeaderProps {
  y: number | null
  height: number
  label: string
  count: number
  /** A By Place country band (a heading without photos of its own) or the No Location section, which explains itself. */
  kind: 'band' | 'none' | 'plain'
  state: 'none' | 'some' | 'all'
  disabled: boolean
  hidden: boolean
  onTick: () => void
}

function GroupHeader({ y, height, label, count, kind, state, disabled, hidden, onTick }: HeaderProps) {
  const { t, tn } = useI18n()
  const classes = ['ph-hdr', kind === 'band' && 'band', kind === 'none' && 'none', hidden && 'hidden-real'].filter(Boolean).join(' ')
  return (
    <div className={classes} style={y === null ? { height } : { top: y, height }}>
      {kind !== 'band' && (
      <button
        type="button"
        role="checkbox"
        className="dtick"
        aria-checked={state === 'all' ? true : state === 'some' ? 'mixed' : false}
        aria-label={t('photos.select_group', { label })}
        disabled={disabled}
        onClick={onTick}
      >
        {state !== 'none' && <Icon name={state === 'all' ? 'check' : 'minus'} size={14} />}
      </button>
      )}
      <div className="hl">
        <span className="t trunc">{label}</span>
        <span className="c">{tn('photos.count', count)}</span>
        {kind === 'none' && <span className="c trunc">{t('pl.no_location_hint')}</span>}
      </div>
    </div>
  )
}

/** The justified wall: virtualized rows, sticky group header, scrubber, selection, zoom gestures and keyboard. */
export function Gallery({ ref, stream, zoom, flat = false, coverId = null, selection, selecting, fresh, onOpen, onMenu, onPick, onBegin, onSelect, onToggleGroup, onZoomStep, onEmptyClick, onDragging, onScrollTop, onVisibleDate, onSelectionGroup }: GalleryProps) {
  const { t, tn, locale } = useI18n()
  const tag = INTL_TAGS[locale]
  const bp = useBreakpoint()
  const coarse = useCoarse()
  const zoomSpec = ZOOM_SPECS[zoom][bp]
  const spec = useMemo(() => (flat ? { ...zoomSpec, header: 0 } : zoomSpec), [flat, zoomSpec])
  const pad = PADDING[bp]

  const [scroller, setScroller] = useState<HTMLDivElement | null>(null)
  const scrollerRef = useRef<HTMLDivElement | null>(null)
  const bindScroller = useCallback((element: HTMLDivElement | null) => {
    scrollerRef.current = element
    setScroller(element)
  }, [])
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [top, setTop] = useState(0)
  const [current, setCurrent] = useState(0)
  const [stuck, setStuck] = useState(false)
  const [fast, setFast] = useState(false)
  const [focusId, setFocusId] = useState<string | null>(null)
  const overlay = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!scroller) return
    const measure = () => setBox({ w: scroller.clientWidth, h: scroller.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(scroller)
    return () => observer.disconnect()
  }, [scroller])

  const width = Math.max(0, box.w - pad.start - pad.end)
  const { photoById, sections } = stream
  const dayGroups = useMemo(() => (sections ? sectionGroups(stream.days) : groupDays(stream.days, zoom)), [sections, stream.days, zoom])
  const layout: Layout = useMemo(
    () => buildLayout(groupInputs(dayGroups, stream.byDay), { width, spec, bottom: pad.bottom }),
    [dayGroups, stream.byDay, width, spec, pad.bottom],
  )

  const live = useRef({ layout, spec, box, zoom })
  const lastTop = useRef(0)
  const lastDate = useRef<string | null>(null)
  const previous = useRef<{ layout: Layout; zoom: Zoom } | null>(null)

  // Position-dependent chrome that must not re-render the wall: the sticky header's push, and what the toolbar shows.
  const applyScroll = useCallback(
    (y: number) => {
      const { layout: l, spec: s, box: b } = live.current
      lastTop.current = y
      setTop((prev) => (Math.abs(prev - y) > b.h * 0.25 ? y : prev))
      const g = groupAt(l, y)
      setCurrent(g)
      setStuck(y > 0)
      const next = l.groups[g + 1]
      if (overlay.current) overlay.current.style.transform = `translateY(${next ? Math.min(0, next.y - y - s.header) : 0}px)`
      const date = l.groups[g]?.date ?? null
      if (date !== lastDate.current) {
        lastDate.current = date
        onVisibleDate(date)
      }
      onScrollTop(y)
    },
    [onScrollTop, onVisibleDate],
  )

  // The layout changed (photos arrived above, the width or the zoom changed): keep the first visible photo where it was.
  useLayoutEffect(() => {
    const before = previous.current
    previous.current = { layout, zoom }
    live.current = { layout, spec, box, zoom }
    if (!scroller) return
    const y = lastTop.current
    if (before && before.layout !== layout && y > 0) {
      const anchor = anchorAt(before.layout, y)
      const next = anchor ? scrollForAnchor(layout, anchor) : null
      if (next !== null && next !== y) scroller.scrollTop = next
    }
    applyScroll(scroller.scrollTop)
  }, [layout, spec, box, zoom, scroller, applyScroll])

  // Scroll events: one animation frame at a time; fast scrolling pauses thumbnail requests.
  useEffect(() => {
    if (!scroller) return
    let frame = 0
    let settle: number | undefined
    let last = { y: scroller.scrollTop, t: performance.now() }
    const tick = (now: number) => {
      frame = 0
      const y = scroller.scrollTop
      const speed = (Math.abs(y - last.y) / Math.max(1, now - last.t)) * 1000
      last = { y, t: now }
      if (speed > FAST_VIEWPORTS_PER_S * live.current.box.h) setFast(true)
      window.clearTimeout(settle)
      settle = window.setTimeout(() => setFast(false), FAST_SETTLE_MS)
      applyScroll(y)
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(tick)
    }
    scroller.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      scroller.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(frame)
      window.clearTimeout(settle)
    }
  }, [scroller, applyScroll])

  // Ctrl/Cmd + wheel zooms one step per 120 units of delta, at most every 250 ms.
  useEffect(() => {
    if (!scroller) return
    let sum = 0
    let wait: number | undefined
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return
      event.preventDefault()
      sum += event.deltaY
      if (wait !== undefined || Math.abs(sum) < WHEEL_STEP) return
      onZoomStep(sum < 0 ? 1 : -1)
      sum = 0
      wait = window.setTimeout(() => (wait = undefined), WHEEL_DEBOUNCE_MS)
    }
    scroller.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      scroller.removeEventListener('wheel', onWheel)
      window.clearTimeout(wait)
    }
  }, [scroller, onZoomStep])

  // The window of rows to render: the viewport plus a buffer; the focused photo's row always stays in it.
  const win = useMemo(() => rowWindow(layout, top - BUFFER_ABOVE * box.h, top + (1 + BUFFER_BELOW) * box.h), [layout, top, box.h])
  const firstPhoto = useMemo(() => layout.rows.find((row) => row.tiles)?.tiles?.[0]?.id ?? null, [layout])
  const focusable = focusId && layout.rowOf.has(focusId) ? focusId : firstPhoto
  const focusRow = focusable ? layout.rowOf.get(focusable) : undefined

  // Tell the store which days are on screen so it fetches them.
  const { want } = stream
  useEffect(() => {
    if (win.end <= win.first) return
    const from = layout.rows[win.first].group
    const to = layout.rows[win.end - 1].group
    want('view', dayGroups.slice(from, to + 1).flatMap((g) => g.dates))
  }, [layout, win, dayGroups, want])

  const dateFormat = useMemo(() => new Intl.DateTimeFormat(tag, { dateStyle: 'long', timeZone: 'UTC' }), [tag])
  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio
  const today = localDateKey(new Date())

  const headerOf = (g: number): Pick<HeaderProps, 'label' | 'count' | 'kind'> => {
    const section = sections?.[g]
    if (!section) return { label: groupLabel(dayGroups[g].key, zoom, tag, today), count: dayGroups[g].count, kind: 'plain' }
    return { label: sectionTitle(section, tag, t('pl.no_location')), count: section.count, kind: section.kind === 'country' ? 'band' : section.kind === 'none' ? 'none' : 'plain' }
  }

  const groupIds = useCallback(
    (g: number) => {
      const group = layout.groups[g]
      const ids: string[] = []
      for (let i = group.firstRow; i < group.endRow; i++) for (const tile of layout.rows[i].tiles ?? []) ids.push(tile.id)
      return ids
    },
    [layout],
  )
  const tickState = (ids: readonly string[]): 'none' | 'some' | 'all' => {
    const n = ids.filter((id) => selection.has(id)).length
    return n === 0 ? 'none' : n === ids.length ? 'all' : 'some'
  }

  const [firstSelected] = selection
  const selectionGroup = (() => {
    if (flat || firstSelected === undefined) return null
    const row = layout.rowOf.get(firstSelected)
    if (row === undefined) return null
    const g = layout.rows[row].group
    const ids = groupIds(g)
    return selection.size <= ids.length && ids.filter((id) => selection.has(id)).length === selection.size ? headerOf(g).label : null
  })()
  useEffect(() => onSelectionGroup(selectionGroup), [selectionGroup, onSelectionGroup])

  const seen = useRef(new Set<string>())
  useEffect(() => {
    if (fast) return
    for (let i = win.first; i < win.end; i++) for (const tile of layout.rows[i].tiles ?? []) seen.current.add(tile.id)
  })

  // Keyboard focus: after a move the target tile is rendered (its row is kept in the window), then focused.
  const refocus = useRef(false)
  useEffect(() => {
    if (!refocus.current || !focusId || !scroller) return
    const element = scroller.querySelector<HTMLElement>(`[data-id="${CSS.escape(focusId)}"]`)
    if (!element) return
    refocus.current = false
    element.focus({ preventScroll: true })
  })

  const revealRow = (index: number) => {
    const row = layout.rows[index]
    if (!scroller || !row) return
    if (row.y - spec.header < scroller.scrollTop) scroller.scrollTop = Math.max(0, row.y - spec.header - 4)
    else if (row.y + row.h > scroller.scrollTop + box.h) scroller.scrollTop = row.y + row.h - box.h + 8
  }

  useImperativeHandle(ref, () => ({
    scrollToTop: () => scroller?.scrollTo({ top: 0 }),
    reveal: (id) => {
      const row = layout.rows[layout.rowOf.get(id) ?? -1]
      const visible = row && scroller && row.y >= scroller.scrollTop && row.y + row.h <= scroller.scrollTop + box.h
      if (row && scroller && !visible) scroller.scrollTop = Math.max(0, row.y - (box.h - row.h) / 2)
    },
  }))

  const idOf = (event: { target: EventTarget }) => (event.target as Element).closest<HTMLElement>('[data-id]')?.dataset.id

  const order = useMemo(() => layout.rows.flatMap((row) => row.tiles?.map((tile) => tile.id) ?? []), [layout])
  const dragSelect = useDragSelect({
    scroller: scrollerRef,
    order,
    selection,
    height: layout.height,
    hitTest: (area) => tilesTouching(layout, pad.start, area),
    layout,
    canStart: (target) => target instanceof Element && target.closest('button, a, input') === null,
    itemOf: (target) => (target instanceof Element && !target.closest('button') ? (target.closest<HTMLElement>('[data-id]')?.dataset.id ?? null) : null),
    topInset: flat ? 0 : spec.header,
    onSelect,
    onHold: (id) => {
      const photo = photoById.get(id)
      if (photo) onBegin(photo)
    },
    onActive: onDragging,
  })

  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ start: number; done: boolean } | null>(null)

  // Empty space is anything but a photo, a group header or a control. A press that moves is not a click (R-086).
  const emptyPress = useRef<{ x: number; y: number } | null>(null)
  const isEmpty = (target: EventTarget | null) => target instanceof Element && target.closest('[data-id], .ph-hdr, button') === null
  const onEmptyUp = (event: MouseEvent) => {
    const down = emptyPress.current
    emptyPress.current = null
    if (!down || !isEmpty(event.target) || event.shiftKey || event.metaKey || event.ctrlKey || selection.size === 0) return
    if (Math.hypot(event.clientX - down.x, event.clientY - down.y) <= 4) onEmptyClick()
  }

  const onPointerDown = (event: PointerEvent) => {
    emptyPress.current = event.button === 0 && isEmpty(event.target) ? { x: event.clientX, y: event.clientY } : null
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pointers.current.size === 2) {
      dragSelect.onPointerCancel() // a second finger is a pinch, not a hold or a slide
      const [a, b] = [...pointers.current.values()]
      pinch.current = { start: Math.hypot(a.x - b.x, a.y - b.y), done: false }
      return
    }
    dragSelect.onPointerDown(event)
  }

  const onPointerMove = (event: PointerEvent) => {
    if (pointers.current.has(event.pointerId)) pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    dragSelect.onPointerMove(event)
    if (pinch.current && !pinch.current.done && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      const scale = Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.start
      // Fingers apart bring the photos closer (towards Days); together moves back towards Years. One step per gesture.
      if (Math.abs(scale - 1) >= PINCH_STEP) {
        pinch.current.done = true
        onZoomStep(scale > 1 ? 1 : -1)
      }
    }
  }

  const onPointerEnd = (event: PointerEvent) => {
    pointers.current.delete(event.pointerId)
    if (pointers.current.size < 2) pinch.current = null
    dragSelect.onPointerUp(event)
  }

  const onClick = (event: MouseEvent) => {
    if (dragSelect.consumeClick()) return // the click that ends a box or a touch hold
    const id = idOf(event)
    if (!id) return onEmptyUp(event)
    const photo = photoById.get(id)
    if (!photo) return
    setFocusId(id)
    // Like My Files: a click selects (Shift extends, Cmd/Ctrl toggles, the round tick toggles) and a double-click opens; on touch a tap opens, or toggles while selecting.
    if (coarse) {
      if (selecting) onPick(photo, 'toggle')
      else onOpen(photo)
      return
    }
    const onTick = (event.target as Element).closest('.tk') !== null
    if (event.shiftKey) onPick(photo, 'range')
    else if (onTick || event.metaKey || event.ctrlKey) onPick(photo, 'toggle')
    else onPick(photo, 'replace')
  }

  const onContextMenu = (event: MouseEvent) => {
    const photo = photoById.get(idOf(event) ?? '')
    if (!photo) return
    event.preventDefault()
    if (coarse) return // a touch hold selects (R-105)
    // The menu key has no pointer position: the menu opens next to the photo.
    onMenu(photo, event.button === 2 ? { x: event.clientX, y: event.clientY } : (event.target as Element))
  }

  const onDoubleClick = (event: MouseEvent) => {
    const photo = photoById.get(idOf(event) ?? '')
    if (photo && !coarse) onOpen(photo)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const id = idOf(event) ?? focusable
    const photo = id ? photoById.get(id) : undefined
    const mod = event.metaKey || event.ctrlKey
    if (mod && event.key.toLowerCase() === 'a') {
      // The day (or place) of the photo in focus, never the whole library (R-105).
      event.preventDefault()
      const at = idOf(event)
      const row = at ? layout.rowOf.get(at) : undefined
      onSelect(new Set([...selection, ...groupIds(row === undefined ? current : layout.rows[row].group)]))
    } else if (event.key === '+' || event.key === '=') onZoomStep(1)
    else if (event.key === '-') onZoomStep(-1)
    else if (!photo || mod) return
    else if (event.key === 'Enter') onOpen(photo)
    else if (event.key === ' ') {
      event.preventDefault()
      onPick(photo, event.shiftKey ? 'range' : 'toggle')
    } else if (KEY_MOVES[event.key]) {
      event.preventDefault()
      const target = moveFocus(layout, photo.id, KEY_MOVES[event.key], box.h)
      const next = target ? photoById.get(target) : undefined
      if (!target || !next) return
      setFocusId(target)
      refocus.current = true
      revealRow(layout.rowOf.get(target) ?? 0)
      if (event.shiftKey) onPick(next, 'range')
    } else return
    event.stopPropagation()
  }

  const rows: ReactNode[] = []
  const renderRow = (index: number) => {
    const row = layout.rows[index]
    if (row.tiles) {
      for (const tile of row.tiles) {
        const photo = photoById.get(tile.id)
        if (!photo) continue
        rows.push(
          <Tile
            key={tile.id}
            photo={photo}
            x={pad.start + tile.x}
            y={row.y}
            w={tile.w}
            h={row.h}
            radius={spec.radius}
            selected={selection.has(tile.id)}
            focusable={tile.id === focusable}
            fresh={fresh.has(tile.id)}
            showImage={!fast || seen.current.has(tile.id)}
            size={thumbnailSize(row.h, dpr)}
            label={`${photo.name}, ${dateFormat.format(Date.parse(photo.taken_at))}${photo.favorite ? `, ${t('fav.add')}` : ''}${photo.hidden ? `, ${t('nav.hidden')}` : ''}`}
            selectLabel={t('photos.select_photo', { name: photo.name })}
            heic={t('photos.heic')}
            coverLabel={tile.id === coverId && flat && tile.id !== firstPhoto ? t('al.cover') : null}
          />,
        )
      }
    } else {
      const each = (width - spec.gap * (row.placeholders - 1)) / row.placeholders
      for (let k = 0; k < row.placeholders; k++) {
        rows.push(<div key={`s${index}-${k}`} className="sk-ph" style={{ left: pad.start + Math.round(k * (each + spec.gap)), top: row.y, width: Math.round(each), height: row.h, borderRadius: spec.radius }} />)
      }
    }
  }
  for (let i = win.first; i < win.end; i++) renderRow(i)
  if (focusRow !== undefined && (focusRow < win.first || focusRow >= win.end)) renderRow(focusRow)

  const headerTop = top - BUFFER_ABOVE * box.h
  const headerBottom = top + (1 + BUFFER_BELOW) * box.h
  const firstHeader = groupAt(layout, headerTop)
  const headers: ReactNode[] = []
  for (let g = firstHeader; !flat && g < layout.groups.length && layout.groups[g].y <= headerBottom; g++) {
    const group = layout.groups[g]
    const ids = groupIds(g)
    headers.push(
      <GroupHeader
        key={group.key}
        y={group.y}
        height={spec.header}
        {...headerOf(g)}
        state={tickState(ids)}
        disabled={!group.loaded}
        hidden={stuck && g === current}
        onTick={() => onToggleGroup(ids)}
      />,
    )
  }

  const stuckGroup = layout.groups[current]
  const stuckIds = stuckGroup ? groupIds(current) : []
  return (
    <div className={selecting ? 'pwrap sel-mode' : 'pwrap'} style={{ '--px': `${bp === 'phone' ? 16 : pad.start}px` } as CSSProperties}>
      <div className="sr-only" role="status">
        {dragSelect.settled === null ? '' : tn('photos.selected', dragSelect.settled)}
      </div>
      <div
        ref={bindScroller}
        className="pscroll"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={(event) => {
          pointers.current.delete(event.pointerId)
          pinch.current = null
          dragSelect.onPointerCancel()
        }}
        onClick={onClick}
        onContextMenu={(event) => idOf(event) && coarse && event.preventDefault()}
      >
        <div className="pcanvas" style={{ height: layout.height }}>
          <div key={zoom} className="ptiles" role="listbox" aria-multiselectable="true" aria-label={t('photos.title')} onDoubleClick={onDoubleClick}
        onContextMenu={onContextMenu} onKeyDown={onKeyDown}>
            {rows}
          </div>
          <div className="phdrs">{headers}</div>
          <MarqueeBox box={dragSelect.box} fading={dragSelect.fading} />
        </div>
      </div>
      {!flat && (
      <div ref={overlay} className="stick" style={{ height: spec.header, visibility: stuck && stuckGroup ? 'visible' : 'hidden' }}>
        {stuckGroup && (
          <GroupHeader
            y={null}
            height={spec.header}
            {...headerOf(current)}
            state={tickState(stuckIds)}
            disabled={!stuckGroup.loaded}
            hidden={false}
            onTick={() => onToggleGroup(stuckIds)}
          />
        )}
      </div>
      )}
      {scroller && !flat && <Scrubber layout={layout} zoom={zoom} scroller={scroller} viewport={box.h} tag={tag} sections={sections} />}
    </div>
  )
}
