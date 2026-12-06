import { useSyncExternalStore } from 'react'
import { ITEMS_TYPE, verdictFor, type DragSession, type DropVerdict } from './dnd'

/** A place items can be dropped: a folder, or the root (`id` null). */
export interface DropTarget {
  id: string | null
  name: string
}

// One drag exists at a time and its data cannot be read before the drop, so it lives here for every drop target
// (tiles, breadcrumb, sidebar). The Files screen registers what a drop does.
let session: DragSession | null = null
let handler: ((dropped: DragSession, target: DropTarget) => void) | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((listener) => listener())

export const currentDrag = () => session

export function beginDrag(next: DragSession): void {
  session = next
  emit()
}

export function endDrag(): void {
  if (!session) return
  session = null
  emit()
}

/** The Files screen says what happens on a drop; returns the function that removes it. */
export function setDropHandler(next: (dropped: DragSession, target: DropTarget) => void): () => void {
  handler = next
  return () => {
    if (handler === next) handler = null
  }
}

/** Finishes the drag and hands the items to the registered handler. */
export function dropOn(target: DropTarget): void {
  const dropped = session
  endDrag()
  if (dropped) handler?.(dropped, target)
}

export function useDragSession(): DragSession | null {
  return useSyncExternalStore(
    (callback) => {
      listeners.add(callback)
      return () => listeners.delete(callback)
    },
    () => session,
  )
}

/** Is this event part of an internal drag (not files from the OS)? */
export const isInternalDrag = (event: { dataTransfer: DataTransfer | null }): boolean => session !== null && (event.dataTransfer?.types.includes(ITEMS_TYPE) ?? false)

export const verdictOf = (targetId: string | null): DropVerdict | null => (session ? verdictFor(session, targetId) : null)
