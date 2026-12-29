import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { SelectMode } from '../files/Collection'
import { rangeIds, toggleId } from '../files/model'
import { modalOpen } from './modal'

/** What a click on a row does to the selection: replace it, toggle one id, or add the range from the anchor in reading order. */
export function applyRowSelect(selection: ReadonlySet<string>, order: readonly string[], anchor: string | null, id: string, mode: SelectMode): Set<string> {
  if (mode === 'replace') return new Set([id])
  if (mode === 'toggle') return toggleId(selection, id)
  return new Set([...selection, ...rangeIds(order, anchor ?? id, id)])
}

/** The click modifiers decide the mode (Cmd on macOS, Ctrl elsewhere: toggle; Shift: range). */
export const modeOf = (event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }): SelectMode => (event.shiftKey ? 'range' : event.metaKey || event.ctrlKey ? 'toggle' : 'replace')

export interface RowSelection {
  selected: ReadonlySet<string>
  select: (id: string, mode: SelectMode) => void
  /** Replaces the whole selection (a box or a slide). */
  set: (ids: ReadonlySet<string>) => void
  clear: () => void
  /** True while a box or a slide runs: the count is announced once at its end. */
  dragging: boolean
  setDragging: (dragging: boolean) => void
  /** Everything of a list with more than one row is selected (the bar then names the list). */
  all: boolean
}

const NONE: ReadonlySet<string> = new Set()

/**
 * The selection of a list of rows (R-105): click, Cmd/Ctrl+click, Shift+click, Esc to clear, Cmd/Ctrl+A for all.
 * `order` is every selectable id in reading order; ids that left it drop out of the selection. The keys are ignored
 * while `enabled` is false (a dialog or a preview owns them) and while typing.
 */
export function useRowSelection(order: readonly string[], enabled: boolean): RowSelection {
  const [raw, setRaw] = useState<ReadonlySet<string>>(NONE)
  const [dragging, setDragging] = useState(false)
  const anchor = useRef<string | null>(null)
  const selected = useMemo(() => {
    const live = order.filter((id) => raw.has(id))
    return live.length === raw.size ? raw : new Set(live)
  }, [order, raw])

  const select = useCallback(
    (id: string, mode: SelectMode) => {
      setRaw(applyRowSelect(selected, order, anchor.current, id, mode))
      if (mode !== 'range') anchor.current = id
    },
    [selected, order],
  )
  const clear = useCallback(() => setRaw(NONE), [])

  // A layout effect: the keys must see the rows from the moment they are on screen, not a task later.
  useLayoutEffect(() => {
    if (!enabled) return
    const onKeyDown = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]') !== null
      if (typing || modalOpen()) return
      if (event.key === 'Escape' && selected.size > 0) setRaw(NONE)
      else if (event.key.toLowerCase() === 'a' && (event.metaKey || event.ctrlKey) && !event.altKey && order.length > 0) {
        event.preventDefault()
        setRaw(new Set(order))
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [enabled, selected, order])

  return { selected, select, set: setRaw, clear, dragging, setDragging, all: order.length > 1 && selected.size === order.length }
}
