import { ApiError } from '../api/client'
import type { FileItem } from '../api/files'

/** Custom drag type: an internal drag carries it, so the page can tell it from files dragged in from the OS. */
export const ITEMS_TYPE = 'application/x-cloudhome-items'

/** What is being dragged and where it came from (a drag's data is unreadable until the drop, so the page keeps it). */
export interface DragSession {
  items: readonly FileItem[]
  /** The folder the items sit in (`null` = root). */
  from: string | null
}

/** `ok` can take the drop; `self` is a dragged folder itself; `same` is the folder the items already sit in. */
export type DropVerdict = 'ok' | 'self' | 'same'

/**
 * The drop targets on screen are the folders of the current folder, the ancestors in the breadcrumb and the root, so no
 * descendant of a dragged folder is ever a target: "itself" and "where it already is" are the invalid cases.
 */
export function verdictFor(session: DragSession, targetId: string | null): DropVerdict {
  if (targetId !== null && session.items.some((item) => item.id === targetId)) return 'self'
  return session.from === targetId ? 'same' : 'ok'
}

export interface MoveOutcome {
  moved: FileItem[]
  /** Refused because the target already has an item with that name (the server answers 409 and never renames on move). */
  exists: FileItem[]
  /** Any other failure; the first error is kept for its message. */
  failed: FileItem[]
  firstError: unknown
}

/** Runs `send` for every item, `concurrency` at a time, and reports which items made it. Nothing is thrown. */
export async function moveAll(items: readonly FileItem[], send: (item: FileItem) => Promise<unknown>, concurrency = 2): Promise<MoveOutcome> {
  const outcome: MoveOutcome = { moved: [], exists: [], failed: [], firstError: undefined }
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const item = items[next++]
      try {
        await send(item)
        outcome.moved.push(item)
      } catch (cause) {
        if (cause instanceof ApiError && cause.status === 409) outcome.exists.push(item)
        else {
          outcome.failed.push(item)
          outcome.firstError ??= cause
        }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker))
  const order = new Map(items.map((item, i) => [item.id, i]))
  const byOrder = (a: FileItem, b: FileItem) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)
  outcome.moved.sort(byOrder)
  outcome.exists.sort(byOrder)
  outcome.failed.sort(byOrder)
  return outcome
}

/** The placeholder row of "New Folder": a folder that exists only in the browser until its name is confirmed. */
export const PLACEHOLDER_ID = '\0new-folder'
