import { useEffect, useLayoutEffect, useMemo, useRef, useState, type HTMLAttributes, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { useCoarse } from '../files/useCoarse'
import { rowsIn } from '../files/marquee'
import { MarqueeBox } from '../files/MarqueeBox'
import { visibleRange } from '../files/model'
import { useDragSelect } from '../files/useDragSelect'
import type { Anchor } from './floating'
import { Icon } from './Icon'
import { modeOf, type RowSelection } from './rowSelection'

const isBlank = (target: EventTarget | null) => target instanceof Element && target.closest('.rrow, button, a, input') === null
const isControl = (target: EventTarget | null) => target instanceof Element && target.closest('button, a, input') !== null
const NONE: ReadonlySet<string> = new Set()

/** The row an arrow key moves to from `index`, or null for any other key and at the ends. */
function rowAfterKey(key: string, index: number, count: number): number | null {
  const next = key === 'ArrowDown' ? index + 1 : key === 'ArrowUp' ? index - 1 : key === 'Home' ? 0 : key === 'End' ? count - 1 : -1
  return next >= 0 && next < count ? next : null
}

/**
 * A scrolling list of fixed-height rows that only renders the rows in view (plus a few more). With `selection` it has the
 * one selection model of every list (R-105): click, Cmd/Ctrl and Shift click, a box on desktop, press-and-hold then slide
 * on touch. Without it, it is a plain list: the arrow keys, Home and End move between the rows' `[data-focus]` elements.
 */
export function VirtualRows<T>({
  items,
  rowHeight,
  itemKey,
  render,
  label,
  selection,
  onOpen,
  onMenu,
  header,
  instead,
  body,
  initialTop,
  focusRow,
  focusable = false,
}: {
  items: readonly T[]
  rowHeight: number
  itemKey: (item: T) => string
  render: (item: T) => ReactNode
  label: string
  selection?: RowSelection
  /** A double-click on a row, outside its buttons and links. */
  onOpen?: (item: T) => void
  /** A right-click on a row, outside its buttons and links: the row's menu. A finger's hold selects instead. */
  onMenu?: (item: T, at: Anchor) => void
  /** Scrolls together with the rows, above them. */
  header?: ReactNode
  /** Shown when there are no rows: loading, empty and error states. */
  instead?: ReactNode
  /** Attributes of the element around the rows (a tab panel). */
  body?: HTMLAttributes<HTMLDivElement>
  /** Where the list is scrolled to when it appears. */
  initialTop?: number
  /** A new object scrolls that row into view and focuses it. */
  focusRow?: { key: string } | null
  /** For rows without a control of their own: the list itself takes the focus, so the keyboard can scroll it. */
  focusable?: boolean
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const head = useRef<HTMLDivElement>(null)
  const wanted = useRef<string | null>(null)
  const [metrics, setMetrics] = useState({ top: 0, height: 800, head: 0 })
  const coarse = useCoarse()
  const selected = selection?.selected ?? NONE

  const measure = () => {
    const element = scroller.current
    if (element) setMetrics({ top: element.scrollTop, height: element.clientHeight, head: head.current?.offsetHeight ?? 0 })
  }

  useLayoutEffect(() => {
    if (scroller.current && initialTop) scroller.current.scrollTop = initialTop
    // Only where the list starts; later scrolling is the person's.
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const element = scroller.current
    if (!element) return
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    if (head.current) observer.observe(head.current)
    return () => observer.disconnect()
  }, [])

  const order = useMemo(() => items.map(itemKey), [items, itemKey])
  /** The content: the header, then the rows. */
  const height = metrics.head + items.length * rowHeight
  const drag = useDragSelect({
    scroller,
    order,
    selection: selected,
    height,
    hitTest: (box) => rowsIn(box, metrics.head, rowHeight, items.length).map((index) => order[index]),
    layout: `${items.length}:${rowHeight}`,
    canStart: (target) => selection !== undefined && isBlank(target),
    itemOf: (target) => (selection && target instanceof Element && !isControl(target) ? (target.closest<HTMLElement>('[data-key]')?.dataset.key ?? null) : null),
    onSelect: (ids) => selection?.set(ids),
    onHold: (id) => selection?.select(id, 'toggle'),
    onActive: selection?.setDragging,
  })

  const focusWanted = () => {
    const row = Array.from(scroller.current?.querySelectorAll<HTMLElement>('[data-key]') ?? []).find((element) => element.dataset.key === wanted.current)
    const target = row?.querySelector<HTMLElement>('[data-focus]')
    if (!target) return
    wanted.current = null
    target.focus({ preventScroll: true })
  }

  /** Scrolls first, then focuses: a row out of view is not rendered yet. */
  const reveal = (index: number) => {
    const element = scroller.current
    if (!element || index < 0) return
    const top = (head.current?.offsetHeight ?? 0) + index * rowHeight
    if (top < element.scrollTop) element.scrollTop = top
    else if (top + rowHeight > element.scrollTop + element.clientHeight) element.scrollTop = top + rowHeight - element.clientHeight
    wanted.current = order[index]
    measure()
  }

  useEffect(() => {
    if (focusRow) reveal(order.indexOf(focusRow.key))
  }, [focusRow]) // eslint-disable-line react-hooks/exhaustive-deps -- once per request

  useEffect(() => {
    if (wanted.current !== null) focusWanted()
  })

  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    if (drag.consumeClick() || !selection) return
    const target = event.target instanceof Element ? event.target : null
    const row = target?.closest<HTMLElement>('[data-key]')
    if (!target || !row) {
      if (isBlank(target)) selection.clear()
      return
    }
    if (isControl(target)) return
    const id = row.dataset.key
    if (id === undefined) return
    // A finger: a tap does nothing until a long press started selecting, then it toggles.
    if (coarse) {
      if (selected.size > 0) selection.select(id, 'toggle')
    } else selection.select(id, target.closest('[data-tick]') ? 'toggle' : modeOf(event))
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (selection || !(event.target instanceof Element) || !event.target.matches('[data-focus]')) return
    const at = order.indexOf(event.target.closest<HTMLElement>('[data-key]')?.dataset.key ?? '')
    const next = rowAfterKey(event.key, at, order.length)
    if (next === null) return
    event.preventDefault()
    reveal(next)
  }

  const { first, last } = visibleRange(Math.max(0, metrics.top - metrics.head), metrics.height, rowHeight, items.length)
  return (
    <div
      ref={scroller}
      tabIndex={focusable ? 0 : undefined}
      className={drag.active ? 'scroller marqueeing' : 'scroller'}
      data-scrolled={metrics.top > 8 || undefined}
      onScroll={measure}
      onPointerDown={drag.onPointerDown}
      onPointerMove={drag.onPointerMove}
      onPointerUp={drag.onPointerUp}
      onPointerCancel={drag.onPointerCancel}
      onClick={onClick}
      onKeyDown={onKeyDown}
    >
      {header !== undefined && <div ref={head}>{header}</div>}
      <div {...body}>
        {items.length === 0 ? (
          instead
        ) : (
          <div
            className={selected.size > 0 ? 'virtual rows selecting' : 'virtual rows'}
            role={selection ? 'listbox' : 'list'}
            aria-multiselectable={selection ? true : undefined}
            aria-label={label}
            style={{ height: items.length * rowHeight }}
          >
            <div className="window" style={{ transform: `translateY(${first * rowHeight}px)` }}>
              {items.slice(first, last).map((item, i) => {
                const key = order[first + i]
                return (
                  <div
                    key={key}
                    data-key={key}
                    role={selection ? 'option' : 'listitem'}
                    aria-selected={selection ? selected.has(key) : undefined}
                    className="rrow"
                    style={{ height: rowHeight }}
                    aria-posinset={first + i + 1}
                    aria-setsize={items.length}
                    onDoubleClick={onOpen ? (event) => !isControl(event.target) && onOpen(item) : undefined}
                    onContextMenu={
                      onMenu
                        ? (event) => {
                            if (isControl(event.target)) return
                            event.preventDefault()
                            if (!coarse) onMenu(item, { x: event.clientX, y: event.clientY })
                          }
                        : undefined
                    }
                  >
                    {selection && (
                      <span className="rtick" data-tick="" aria-hidden="true">
                        <Icon name="check" size={14} />
                      </span>
                    )}
                    {render(item)}
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
      {selection && <MarqueeBox box={drag.box} fading={drag.fading} />}
    </div>
  )
}
