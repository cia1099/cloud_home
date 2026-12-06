import { useState, type DragEvent } from 'react'
import { dropOn, isInternalDrag, verdictOf, type DropTarget } from './dragSession'

interface Over {
  state: 'ok' | 'no'
  /** Where the label goes: centred under the element, in viewport coordinates. */
  at: { x: number; y: number }
}

/**
 * Makes an element (breadcrumb segment, sidebar item) accept dragged items. `over` is `ok` while a valid drag is above it,
 * `no` while a dragged folder is above itself. An invalid target never calls preventDefault, so the browser shows "not allowed".
 */
export function useDropTarget(target: DropTarget) {
  const [over, setOver] = useState<Over | null>(null)
  return {
    over: over?.state ?? null,
    at: over?.at ?? null,
    props: {
      onDragOver: (event: DragEvent) => {
        if (!isInternalDrag(event)) return
        const verdict = verdictOf(target.id)
        if (verdict === 'ok') {
          event.preventDefault()
          event.dataTransfer.dropEffect = 'move'
        }
        const state = verdict === 'ok' ? 'ok' : verdict === 'self' ? 'no' : null
        if (state === null) return setOver(null)
        if (over?.state === state) return
        const box = event.currentTarget.getBoundingClientRect()
        setOver({ state, at: { x: box.left + box.width / 2, y: box.bottom + 8 } })
      },
      onDragLeave: (event: DragEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(null)
      },
      onDrop: (event: DragEvent) => {
        if (!isInternalDrag(event) || verdictOf(target.id) !== 'ok') return
        event.preventDefault()
        setOver(null)
        dropOn(target)
      },
    },
  }
}
