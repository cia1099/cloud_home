import { isImageMime } from '../files/model'

export type PhotoChange =
  /** An image appeared (uploaded or restored from the trash). */
  | { kind: 'added'; id: string }
  /** An image left the stream (trashed or deleted). */
  | { kind: 'removed'; id: string }
  /** An image changed (renamed or moved): its entry has to be fetched again. */
  | { kind: 'changed'; id: string }
  /** The scope is unknown: fetch the timeline again. */
  | { kind: 'refresh' }

/** What an SSE `files` event (`{ kind, file, parent_ids }`) means for the photo stream; null when it is no concern of Photos. */
export function photoChange(event: unknown): PhotoChange | null {
  if (typeof event !== 'object' || event === null) return null
  const { kind, file } = event as { kind?: unknown; file?: { id?: unknown; mime_type?: unknown } | null }
  if (file === null || file === undefined) return { kind: 'refresh' }
  if (typeof file.id !== 'string' || !isImageMime(typeof file.mime_type === 'string' ? file.mime_type : null)) return null
  switch (kind) {
    case 'created':
    case 'restored':
      return { kind: 'added', id: file.id }
    case 'deleted':
      return { kind: 'removed', id: file.id }
    case 'updated':
      return { kind: 'changed', id: file.id }
    default:
      return null
  }
}
