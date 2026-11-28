/** A copy of `list` with the item at `from` moved so that it ends up at index `to`. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= list.length) return [...list]
  const next = [...list]
  const [item] = next.splice(from, 1)
  next.splice(Math.max(0, Math.min(to, next.length)), 0, item)
  return next
}

/** Where a picked-up tile goes for an arrow key in a grid of `columns` columns, kept inside `[0, count)`. */
export function stepIndex(index: number, key: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown', columns: number, count: number, rtl: boolean): number {
  const horizontal = rtl ? -1 : 1
  const delta = key === 'ArrowLeft' ? -horizontal : key === 'ArrowRight' ? horizontal : key === 'ArrowUp' ? -columns : columns
  return Math.max(0, Math.min(count - 1, index + delta))
}
