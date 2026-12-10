// How the map and the photo grid light each other up and share one selection (design/photos-map-spec.md sections 13.4 and 13.5).
import type { Pin } from './cluster'

/** The pin that holds most of `ids` (the bigger pin when two tie); null when no pin holds any. */
export function pinHolding(pins: readonly Pin[], ids: ReadonlySet<string>): Pin | null {
  let best: Pin | null = null
  let bestCount = 0
  for (const pin of pins) {
    const count = pin.photos.reduce((n, p) => n + (ids.has(p.id) ? 1 : 0), 0)
    if (count > bestCount || (count === bestCount && count > 0 && best && pin.photos.length > best.photos.length)) [best, bestCount] = [pin, count]
  }
  return best
}

/** What a pin shows: lifted (the linked hover), the open-place ring, and how many of its photos are selected. */
export interface PinMark {
  hot: boolean
  open: boolean
  selected: number
}

export function markPins(pins: readonly Pin[], hot: ReadonlySet<string>, openIds: ReadonlySet<string>, selection: ReadonlySet<string>): ReadonlyMap<string, PinMark> {
  const openPin = openIds.size > 0 ? pinHolding(pins, openIds) : null
  const marks = new Map<string, PinMark>()
  for (const pin of pins) {
    let isHot = false
    let selected = 0
    for (const photo of pin.photos) {
      if (hot.has(photo.id)) isHot = true
      if (selection.has(photo.id)) selected += 1
    }
    marks.set(pin.key, { hot: isHot, open: pin === openPin, selected })
  }
  return marks
}

/** The newest photo of `ids` in the grid's order: where the grid scrolls to when a pin opens. */
export const firstOf = (order: readonly string[], ids: ReadonlySet<string>): string | null => order.find((id) => ids.has(id)) ?? null

/** How many selected photos are not in the area (they are counted and acted on, but drawn nowhere). */
export function outsideCount(selection: ReadonlySet<string>, area: ReadonlySet<string>): number {
  let outside = 0
  for (const id of selection) if (!area.has(id)) outside += 1
  return outside
}
