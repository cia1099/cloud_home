import type { Bounds } from '../api/photos'
import type { Snap } from './sheetSnap'

/** Whether a key pressed with focus on `target` belongs to the split view: focus is nowhere, or on the page around the view (not in a field, a menu or a dialog). */
export function keyBelongsToSplit(target: EventTarget | null): boolean {
  const element = target as Element | null
  if (typeof element?.closest !== 'function') return false
  if (element.tagName === 'BODY') return true
  return !element.closest('input, textarea, select, [contenteditable], [role="dialog"], [role="menu"], [aria-modal="true"]')
}

/**
 * The area the grid keeps while the phone's sheet is moving or full, when the map is covered or shrinking (design/photos-map-spec.md section 13.7):
 * the area at the start of the drag, or when the sheet is opened to full by other means, until the sheet rests at a lower snap.
 */
export function heldArea(held: Bounds | null, current: Bounds | null, change: { drag: true } | { snap: Snap }): Bounds | null {
  if ('drag' in change) return held ?? current
  return change.snap === 2 ? (held ?? current) : null
}
