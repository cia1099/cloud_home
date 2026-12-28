import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import type { FileItem, SearchItem } from '../api/files'
import { Icon } from '../components/Icon'
import type { Anchor } from '../components/floating'
import { useI18n } from '../i18n/useI18n'
import { ITEMS_TYPE, PLACEHOLDER_ID, verdictFor } from './dnd'
import { setDragImage } from './dragImage'
import { beginDrag, currentDrag, dropOn, endDrag, isInternalDrag, useDragSession } from './dragSession'
import { DropTip } from './DropTip'
import { FileGlyph, MediaDuration } from './FileGlyph'
import { COLOR_NAME_KEY, folderColorOf } from './folderColor'
import { chunk, gridLayout, visibleRange, type Sort, type SortKey } from './model'
import { RenameField } from './RenameField'
import { rowsIn, tilesIn, type Box } from './marquee'
import { MarqueeBox } from './MarqueeBox'
import { useDragSelect } from './useDragSelect'
import { useBreakpoint } from '../photos/useBreakpoint'
import type { View } from './prefs'

export type SelectMode = 'replace' | 'toggle' | 'range'

export interface CollectionActions {
  select: (item: FileItem, mode: SelectMode) => void
  /** Replaces the whole selection (the marquee, R-098). */
  setSelection: (ids: ReadonlySet<string>) => void
  clearSelection: () => void
  open: (item: FileItem) => void
  /** Opens the item menu at a right-clicked point or next to its button. */
  menu: (item: FileItem, at: Anchor) => void
  startRename: (item: FileItem) => void
  commitRename: (item: FileItem, name: string) => void
  cancelRename: () => void
  trashSelection: () => void
  /** Right-click or long-press on blank space: the menu of the area (New Folder, Upload, Select All). Absent where nothing can be created. */
  areaMenu?: (at: { x: number; y: number }) => void
}

/** A press on blank space that moves further than this is a drag (rubber-band), not a click. */
const CLICK_SLOP = 4
/** Long-press on blank space (touch) opens the area menu. */
const LONG_PRESS_MS = 450
const LONG_PRESS_SLOP = 8

/** Blank space: anything that is not an item, a column header or a control. In the list the gutters beside the rows are blank. */
const isBlank = (target: EventTarget | null) => target instanceof Element && target.closest('.tile, .lrow, .lhead, button, a, input, .more-row') === null

const LIST_ROW = 56
const GRID_TOP = 20

/** The slot for the item's secondary line: where a search hit lives, otherwise nothing. */
const locationOf = (item: FileItem | SearchItem) => ('parent_path' in item ? item.parent_path : null)

interface Props {
  items: readonly (FileItem | SearchItem)[]
  view: View
  sort: Sort
  onSort: (key: SortKey) => void
  selection: ReadonlySet<string>
  renamingId: string | null
  renameError: string | null
  coarse: boolean
  label: string
  actions: CollectionActions
  /** Scrolls together with the items, above them (the search field on a phone). */
  header?: ReactNode
  /** Shown in place of the items: loading, empty and error states. */
  instead?: ReactNode
  /** Rendered after the last row (the "Show More" button of search results). */
  footer?: ReactNode
  /** Scrolls this item into view (Show in Folder from Photos, a new folder). */
  revealId?: string | null
  /** Briefly highlights this item (the folder just created). */
  flashId?: string | null
  /** Items can be dragged onto folders (My Files while online). */
  movable?: boolean
  /** Tells the page that a marquee drag is running, so it does not announce every intermediate count. */
  onMarquee?: (active: boolean) => void
}

/** Windowed grid or list: only the rows near the viewport are in the DOM, so folders with thousands of items stay fast. */
export function Collection({ items, view, sort, onSort, selection, renamingId, renameError, coarse, label, actions, header, instead, footer, revealId = null, flashId = null, movable = false, onMarquee }: Props) {
  const { t, tn, bytes, date, shortDate } = useI18n()
  const scroller = useRef<HTMLDivElement>(null)
  const head = useRef<HTMLDivElement>(null)
  const [metrics, setMetrics] = useState({ width: 0, height: 0, top: 0, head: 0 })
  const phone = useBreakpoint() === 'phone'
  const [active, setActive] = useState(0)
  const focusAfterRender = useRef(false)
  const revealed = useRef<string | null>(null)
  const drag = useDragSession()
  const [over, setOver] = useState<{ id: string; ok: boolean } | null>(null)
  const [cleared, setCleared] = useState(false)
  const press = useRef<{ x: number; y: number; blank: boolean; timer: number | null; fired: boolean } | null>(null)

  // A drag cancelled with Esc or dropped outside the window ends on the source (dragend); a window-level listener also covers a source that was unmounted.
  useEffect(() => {
    window.addEventListener('dragend', endDrag)
    return () => window.removeEventListener('dragend', endDrag)
  }, [])

  useEffect(() => {
    if (!cleared) return
    const timer = window.setTimeout(() => setCleared(false), 1500)
    return () => window.clearTimeout(timer)
  }, [cleared])

  useLayoutEffect(() => {
    const element = scroller.current
    if (!element) return
    const measure = () => setMetrics((m) => ({ ...m, width: element.clientWidth, height: element.clientHeight, head: head.current?.offsetHeight ?? 0 }))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    if (head.current) observer.observe(head.current)
    return () => observer.disconnect()
  }, [header !== undefined]) // eslint-disable-line react-hooks/exhaustive-deps -- the header node comes and goes with the breakpoint

  const grid = gridLayout(metrics.width, phone)
  const columns = view === 'grid' ? grid.columns : 1
  const rowHeight = view === 'grid' ? grid.tile + grid.gap : LIST_ROW
  const top = view === 'grid' ? GRID_TOP : 0
  const rows = view === 'grid' ? chunk(items, columns) : items.map((item) => [item])
  const columnHead = view === 'list' ? 36 : 0
  /** Where the first row begins: after the header, the sticky column titles and the padding of the grid. */
  const start = metrics.head + columnHead + top
  const { first, last } = visibleRange(metrics.top - start, metrics.height, rowHeight, rows.length)
  const activeIndex = Math.min(active, Math.max(0, items.length - 1))
  const order = useMemo(() => items.map((item) => item.id).filter((id) => id !== PLACEHOLDER_ID), [items])
  const contentHeight = start + rows.length * rowHeight
  // The rows are laid out by this file, so the hit test is arithmetic on their geometry; rows that are not rendered count.
  const hitTest = (area: Box) => {
    const element = scroller.current
    if (!element) return []
    const style = getComputedStyle(element.querySelector('.vrow') ?? element)
    const hits =
      view === 'list'
        ? rowsIn(area, start, LIST_ROW, items.length)
        : tilesIn(area, { columns, top: start, rowHeight, tileHeight: grid.tile, height: contentHeight, width: element.clientWidth, padding: parseFloat(style.paddingLeft) || 0, gap: parseFloat(style.columnGap) || 0 }, items.length)
    return hits.map((index) => items[index].id).filter((id) => id !== PLACEHOLDER_ID)
  }
  /** The item a touch is on (not its buttons, not the new-folder placeholder). */
  const itemOf = (target: EventTarget | null) => {
    const element = target instanceof Element && !target.closest('button') ? target.closest<HTMLElement>('[data-index]') : null
    const id = element ? items[Number(element.dataset.index)]?.id : undefined
    return id === undefined || id === PLACEHOLDER_ID ? null : id
  }
  const dragSelect = useDragSelect({
    scroller,
    order,
    selection,
    height: contentHeight,
    hitTest,
    layout: `${view}:${columns}:${items.length}`,
    canStart: isBlank,
    itemOf,
    topInset: columnHead,
    onSelect: actions.setSelection,
    onHold: (id) => {
      const item = items.find((candidate) => candidate.id === id)
      if (item) actions.select(item, 'toggle')
    },
    onActive: onMarquee,
  })

  // Keyboard moves scroll the target row into view, then focus it once it has been rendered.
  useEffect(() => {
    if (!focusAfterRender.current) return
    focusAfterRender.current = false
    scroller.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)?.focus()
  })

  const reveal = (index: number) => {
    const element = scroller.current
    if (!element) return
    // The sticky column titles cover the first `columnHead` px of the viewport.
    const rowTop = start + Math.floor(index / columns) * rowHeight
    if (rowTop < element.scrollTop + columnHead) element.scrollTop = rowTop - columnHead
    else if (rowTop + rowHeight > element.scrollTop + element.clientHeight) element.scrollTop = rowTop + rowHeight - element.clientHeight
    setMetrics((m) => ({ ...m, top: element.scrollTop }))
  }

  // Scrolls to the item once it is in the list (a new folder arrives after the request), and again only for another item.
  useEffect(() => {
    if (!revealId) {
      revealed.current = null
      return
    }
    const index = items.findIndex((item) => item.id === revealId)
    if (index < 0 || metrics.height === 0 || revealed.current === revealId) return
    revealed.current = revealId
    setActive(index)
    reveal(index)
  }, [revealId, metrics.height, items]) // reveal reads the current layout

  const moveTo = (index: number, event: KeyboardEvent) => {
    event.preventDefault()
    const clamped = Math.max(0, Math.min(items.length - 1, index))
    const item = items[clamped]
    if (!item) return
    setActive(clamped)
    reveal(clamped)
    focusAfterRender.current = true
    actions.select(item, event.shiftKey ? 'range' : 'replace')
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const item = items[activeIndex]
    const horizontal = view === 'grid'
    switch (event.key) {
      case 'ArrowDown':
        return moveTo(activeIndex + columns, event)
      case 'ArrowUp':
        return moveTo(activeIndex - columns, event)
      case 'ArrowRight':
        if (horizontal) moveTo(activeIndex + 1, event)
        return
      case 'ArrowLeft':
        if (horizontal) moveTo(activeIndex - 1, event)
        return
      case 'Home':
        return moveTo(0, event)
      case 'End':
        return moveTo(items.length - 1, event)
      case 'Enter':
        if (item) {
          event.preventDefault()
          actions.open(item)
        }
        return
      case ' ':
        if (item) {
          event.preventDefault()
          actions.select(item, 'toggle')
        }
        return
      case 'F2':
        if (item) {
          event.preventDefault()
          actions.startRename(item)
        }
        return
      case 'Delete':
      case 'Backspace':
        if (selection.size > 0) {
          event.preventDefault()
          actions.trashSelection()
        }
        return
      case 'Escape':
        return actions.clearSelection()
    }
  }

  const renderItem = (item: FileItem | SearchItem, index: number) => {
    const placeholder = item.id === PLACEHOLDER_ID
    const selected = selection.has(item.id)
    const renaming = renamingId === item.id
    const folder = item.file_type === 'folder'
    const dragged = drag !== null && drag.items.some((dragging) => dragging.id === item.id)
    const dropState = drag !== null && folder && over?.id === item.id ? (over.ok ? 'ok' : 'no') : null
    const color = folder ? folderColorOf(item.color) : null
    const colorName = color ? t(COLOR_NAME_KEY[color]) : ''
    const place = locationOf(item)
    const sub = place === null ? null : t('files.search.location', { path: place || t('nav.files') })
    const size = folder ? '' : bytes(item.size_bytes)
    const name = renaming ? (
      <RenameField key={item.name} item={item} error={renameError} onCommit={(value) => actions.commitRename(item, value)} onCancel={actions.cancelRename} />
    ) : (
      item.name
    )

    const onClick = (event: MouseEvent) => {
      if (dragSelect.consumeClick()) return // the click that ends a touch hold or a drag
      setActive(index)
      if (coarse) {
        if (selection.size === 0) actions.open(item)
        else actions.select(item, 'toggle')
      } else if (event.shiftKey) actions.select(item, 'range')
      else if (event.metaKey || event.ctrlKey) actions.select(item, 'toggle')
      else actions.select(item, 'replace')
    }
    const onDragStart = (event: DragEvent) => {
      if (event.target instanceof Element && event.target.closest('input')) return
      const moving = selected ? items.filter((candidate) => selection.has(candidate.id)) : [item]
      if (!selected) actions.select(item, 'replace')
      beginDrag({ items: moving, from: item.parent_id })
      event.dataTransfer.effectAllowed = 'move'
      event.dataTransfer.setData(ITEMS_TYPE, moving.map((moved) => moved.id).join(','))
      setDragImage(event.dataTransfer, moving.length, event.currentTarget.querySelector('.thumb, .ico'))
    }
    const live = {
      role: 'option',
      draggable: movable && !renaming,
      onDragStart,
      onDragEnd: endDrag,
      'data-drop-id': folder && movable ? item.id : undefined,
      'data-drop-name': folder && movable ? item.name : undefined,
      'aria-label': color ? t('a11y.fc.item', { kind: t('fc.folder'), name: item.name, c: colorName }) : undefined, // colour is never the only signal
      'aria-selected': selected,
      'data-index': index,
      tabIndex: index === activeIndex ? 0 : -1,
      // The keys act on the row that has the focus, however it got there (a screen reader can focus any row).
      onFocus: (event: FocusEvent) => event.target === event.currentTarget && setActive(index),
      onClick,
      onDoubleClick: () => !coarse && !renaming && actions.open(item),
      onContextMenu: (event: MouseEvent) => {
        event.preventDefault()
        if (coarse) return // a touch hold selects (R-105); the item's menu is its "…" button
        if (!selected) actions.select(item, 'replace')
        actions.menu(item, { x: event.clientX, y: event.clientY })
      },
    }
    // The new-folder placeholder only holds its name field: no selection, menu, opening or dragging.
    const common = placeholder ? { role: 'option', 'aria-selected': false, 'data-index': index, tabIndex: -1 } : live
    const stateClass = [dragged && 'dragging', item.id === flashId && 'flash', placeholder && 'nfp'].filter(Boolean).join(' ')
    const mark = folder && item.hide_from_photos && (
      <span className="fmark">
        <Icon name="eyeOff" size={14} />
        <span>{t('fh.marker')}</span>
      </span>
    )
    const tick = (
      <button
        type="button"
        className="tick"
        aria-label={t('files.select_item', { name: item.name })}
        tabIndex={-1}
        onClick={(event) => {
          event.stopPropagation()
          setActive(index)
          actions.select(item, 'toggle')
        }}
      >
        <Icon name="check" size={14} />
      </button>
    )
    const more = (
      <button
        type="button"
        className="ibtn more"
        aria-label={t('files.actions', { name: item.name })}
        aria-haspopup="menu"
        tabIndex={-1}
        onClick={(event) => {
          event.stopPropagation()
          if (!selected) actions.select(item, 'replace')
          actions.menu(item, event.currentTarget)
        }}
      >
        <Icon name="more" size={18} />
      </button>
    )

    if (view === 'grid') {
      return (
        <div key={item.id} className={['tile', selection.size > 0 && 'selecting', dropState === 'ok' && 'drop-ok', stateClass].filter(Boolean).join(' ')} {...common}>
          {!placeholder && tick}
          {!placeholder && more}
          <div className={folder ? 'thumb folder' : 'thumb'}>
            <FileGlyph item={item} size={phone ? (folder ? Math.round(grid.thumb * 1.05) : 44) : folder ? 112 : 56} thumbnail />
          </div>
          <div className="nm">{name}</div>
          <div className="mt">{placeholder ? !renaming && <Icon name="spinner" size={14} className="spin" /> : (sub ?? (folder ? (phone ? shortDate : date)(item.updated_at) : size))}</div>
          {mark}
          <DropTip over={dropState} name={item.name} />
        </div>
      )
    }
    return (
      <div key={item.id} className={['lrow', dropState === 'ok' && 'drop-ok', stateClass].filter(Boolean).join(' ')} {...common}>
        <span className="cb" aria-hidden="true">
          <Icon name="check" size={14} />
        </span>
        <span className="nm">
          <span className={folder ? 'ico f' : 'ico'}>
            <FileGlyph item={item} size={folder ? 30 : 32} thumbnail />
          </span>
          <span className="rn">
            <span className="rn-name">{name}</span>
            {sub ? <span className="sub">{sub}</span> : <MediaDuration item={item} />}
            {mark}
            <span className="sub compact">
              <span className="at-phone">{[folder ? null : size, date(item.updated_at)].filter(Boolean).join(' · ')}</span>
              {colorName && <span className="cname">{colorName}</span>}
            </span>
          </span>
        </span>
        <span className="meta col-color">
          {color && (
            <>
              <span className="cdot" style={{ background: `var(--fc-${color}-2)` }} aria-hidden="true" />
              {colorName}
            </>
          )}
        </span>
        <span className="meta col-date">{date(item.updated_at)}</span>
        <span className="meta col-size num">{folder ? '—' : size}</span>
        {!placeholder && more}
        <DropTip over={dropState} name={item.name} />
      </div>
    )
  }

  const sortButton = (key: SortKey, text: string, className?: string) => (
    <span role="columnheader" className={className} aria-sort={sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" onClick={() => onSort(key)}>
        {text}
        {sort.key === key && <Icon name="chevD" size={14} className={sort.dir === 'asc' ? 'flip' : undefined} />}
      </button>
    </span>
  )

  // Drag over: the folder under the cursor (tile or row) is the target; anything else is not, so the browser shows "not allowed".
  const onDragOver = (event: DragEvent) => {
    const dragging = currentDrag()
    if (!dragging || !isInternalDrag(event)) return
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-drop-id]') : null
    const id = target?.dataset.dropId
    if (!id) return setOver(null)
    const ok = verdictFor(dragging, id) === 'ok'
    if (ok) {
      event.preventDefault()
      event.dataTransfer.dropEffect = 'move'
    }
    setOver((prev) => (prev?.id === id && prev.ok === ok ? prev : { id, ok }))
  }
  const onDragLeave = (event: DragEvent) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(null)
  }
  const onDrop = (event: DragEvent) => {
    const target = isInternalDrag(event) && event.target instanceof Element ? event.target.closest<HTMLElement>('[data-drop-id]') : null
    const dragging = currentDrag()
    setOver(null)
    if (!target?.dataset.dropId || !dragging || verdictFor(dragging, target.dataset.dropId) !== 'ok') return
    event.preventDefault()
    dropOn({ id: target.dataset.dropId, name: target.dataset.dropName ?? '' })
  }

  // Click on blank space deselects (R-086); a press that moves is a drag, not a click. A long press on touch opens the area menu (R-084).
  const stopPress = () => {
    if (press.current?.timer) window.clearTimeout(press.current.timer)
    if (press.current) press.current.timer = null
  }
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const blank = event.button === 0 && isBlank(event.target)
    press.current = { x: event.clientX, y: event.clientY, blank, timer: null, fired: false }
    dragSelect.onPointerDown(event)
    if (blank && event.pointerType === 'touch' && actions.areaMenu) {
      const at = { x: event.clientX, y: event.clientY }
      press.current.timer = window.setTimeout(() => {
        if (!press.current) return
        press.current.fired = true
        actions.areaMenu?.(at)
      }, LONG_PRESS_MS)
    }
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    dragSelect.onPointerMove(event)
    if (press.current?.timer && Math.hypot(event.clientX - press.current.x, event.clientY - press.current.y) > LONG_PRESS_SLOP) stopPress()
  }
  const onBlankClick = (event: MouseEvent) => {
    const down = press.current
    press.current = null
    stopPress()
    if (dragSelect.consumeClick()) return
    if (!down?.blank || down.fired || !isBlank(event.target)) return
    if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > CLICK_SLOP) return
    if (event.shiftKey || event.metaKey || event.ctrlKey || selection.size === 0) return
    actions.clearSelection()
    setCleared(true)
  }
  const onContextMenu = (event: MouseEvent) => {
    if (!isBlank(event.target)) return
    event.preventDefault()
    actions.areaMenu?.({ x: event.clientX, y: event.clientY })
  }

  return (
    <div
      ref={scroller}
      className={dragSelect.active ? 'scroller marqueeing' : 'scroller'}
      onScroll={(event) => {
        const scrolled = event.currentTarget.scrollTop // read now: currentTarget is null by the time a queued state update runs
        setMetrics((m) => ({ ...m, top: scrolled }))
      }}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(event) => {
        stopPress()
        dragSelect.onPointerUp(event)
      }}
      onPointerCancel={() => {
        stopPress()
        dragSelect.onPointerCancel()
      }}
      onClick={onBlankClick}
      onContextMenu={onContextMenu}
    >
      <div className="sr-only" role="status">
        {cleared ? t('files.sel_cleared') : dragSelect.settled === null ? '' : tn('files.selected', dragSelect.settled)}
      </div>
      <MarqueeBox box={dragSelect.box} fading={dragSelect.fading} />
      {header !== undefined && <div ref={head}>{header}</div>}
      {instead ?? (
        <>
          {view === 'list' && (
            <div className="lhead" role="row">
              <span />
              {sortButton('name', t('files.col.name'))}
              <span role="columnheader" className="col-color">
                {t('fc.color')}
              </span>
              {sortButton('modified', t('files.col.modified'), 'col-date')}
              {sortButton('size', t('files.col.size'), 'col-size')}
              <span />
            </div>
          )}
          <div
            role="listbox"
            aria-multiselectable="true"
            aria-label={label}
            className={view === 'grid' ? 'virtual grid' : 'virtual'}
            style={{ height: top + rows.length * rowHeight, ...(view === 'grid' && { '--tile-h': `${grid.tile}px`, '--thumb-h': `${grid.thumb}px` }) } as CSSProperties}
            onKeyDown={onKeyDown}
          >
            <div className={view === 'grid' ? 'window grid-rows' : 'window'} style={{ transform: `translateY(${top + first * rowHeight}px)` }}>
              {rows.slice(first, last).map((row, offset) => (
                <div key={first + offset} className="vrow" style={{ height: rowHeight, gridTemplateColumns: view === 'grid' ? `repeat(${columns}, minmax(0, 1fr))` : undefined }}>
                  {row.map((item, col) => renderItem(item, (first + offset) * columns + col))}
                </div>
              ))}
            </div>
          </div>
        </>
      )}
      {footer}
    </div>
  )
}
