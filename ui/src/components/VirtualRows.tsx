import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { useCoarse } from '../files/useCoarse'
import { rowsIn } from '../files/marquee'
import { MarqueeBox } from '../files/MarqueeBox'
import { visibleRange } from '../files/model'
import { useDragSelect } from '../files/useDragSelect'
import { Icon } from './Icon'
import { modeOf, type RowSelection } from './rowSelection'

const isBlank = (target: EventTarget | null) => target instanceof Element && target.closest('.rrow, button, a, input') === null

/**
 * A scrolling list of fixed-height rows that only renders the rows in view (plus a few more), with the one selection
 * model of every list (R-105): click, Cmd/Ctrl and Shift click, a box on desktop, press-and-hold then slide on touch.
 */
export function VirtualRows<T>({
  items,
  rowHeight,
  itemKey,
  render,
  label,
  selection,
}: {
  items: readonly T[]
  rowHeight: number
  itemKey: (item: T) => string
  render: (item: T) => ReactNode
  label: string
  selection: RowSelection
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const [metrics, setMetrics] = useState({ top: 0, height: 800 })
  const coarse = useCoarse()
  const { selected, select, set, clear, setDragging } = selection

  useEffect(() => {
    const element = scroller.current
    if (!element) return
    const measure = () => setMetrics({ top: element.scrollTop, height: element.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const order = useMemo(() => items.map(itemKey), [items, itemKey])
  const height = items.length * rowHeight
  const drag = useDragSelect({
    scroller,
    order,
    selection: selected,
    height,
    hitTest: (box) => rowsIn(box, 0, rowHeight, items.length).map((index) => order[index]),
    layout: `${items.length}:${rowHeight}`,
    canStart: isBlank,
    itemOf: (target) => (target instanceof Element && !target.closest('button, a, input') ? (target.closest<HTMLElement>('[data-key]')?.dataset.key ?? null) : null),
    onSelect: set,
    onHold: (id) => select(id, 'toggle'),
    onActive: setDragging,
  })

  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    if (drag.consumeClick()) return
    const target = event.target instanceof Element ? event.target : null
    const row = target?.closest<HTMLElement>('[data-key]')
    if (!target || !row) {
      if (isBlank(target)) clear()
      return
    }
    if (target.closest('button, a, input')) return
    const id = row.dataset.key
    if (id === undefined) return
    // A finger: a tap does nothing until a long press started selecting, then it toggles.
    if (coarse) {
      if (selected.size > 0) select(id, 'toggle')
    } else select(id, target.closest('[data-tick]') ? 'toggle' : modeOf(event))
  }

  const { first, last } = visibleRange(metrics.top, metrics.height, rowHeight, items.length)
  return (
    <div
      ref={scroller}
      className={drag.active ? 'scroller marqueeing' : 'scroller'}
      onScroll={(event) => setMetrics({ top: event.currentTarget.scrollTop, height: event.currentTarget.clientHeight })}
      onPointerDown={drag.onPointerDown}
      onPointerMove={drag.onPointerMove}
      onPointerUp={drag.onPointerUp}
      onPointerCancel={drag.onPointerCancel}
      onClick={onClick}
    >
      <div className={selected.size > 0 ? 'virtual rows selecting' : 'virtual rows'} role="listbox" aria-multiselectable="true" aria-label={label} style={{ height }}>
        <div className="window" style={{ transform: `translateY(${first * rowHeight}px)` }}>
          {items.slice(first, last).map((item, i) => {
            const key = itemKey(item)
            return (
              <div key={key} data-key={key} role="option" aria-selected={selected.has(key)} className="rrow" style={{ height: rowHeight }} aria-posinset={first + i + 1} aria-setsize={items.length}>
                <span className="rtick" data-tick="" aria-hidden="true">
                  <Icon name="check" size={14} />
                </span>
                {render(item)}
              </div>
            )
          })}
        </div>
      </div>
      <MarqueeBox box={drag.box} fading={drag.fading} />
    </div>
  )
}
