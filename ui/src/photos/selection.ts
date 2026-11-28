import { rangeIds } from '../files/model'

export type SelectionState = ReadonlySet<string>

/** Click with Shift: adds everything between the last toggled photo and this one (in stream order) to the selection. */
export function extendTo(selection: SelectionState, order: readonly string[], anchor: string | null, target: string): Set<string> {
  return new Set([...selection, ...rangeIds(order, anchor ?? target, target)])
}

/** The header tick: everything of the group is selected, then clear it; otherwise select all of it. */
export function toggleGroup(selection: SelectionState, ids: readonly string[]): Set<string> {
  if (ids.length === 0) return new Set(selection)
  const all = ids.every((id) => selection.has(id))
  const next = new Set(selection)
  for (const id of ids) {
    if (all) next.delete(id)
    else next.add(id)
  }
  return next
}
