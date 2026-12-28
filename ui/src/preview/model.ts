import { downloadUrl, rawUrl, thumbnailUrl, type FileItem } from '../api/files'
import { ownMedia, type MediaApi } from '../api/media'
import { kindOf, splitName } from '../files/model'

/** Where the bytes of a file come from: the user's own files, or a file shared with them. */
export interface MediaSource {
  raw: (id: string) => string
  download: (id: string) => string
  /** Info, poster and subtitles of a media file. */
  media: (id: string) => MediaApi
  /** Small pictures for the thumbnail strip; without them there is no strip. */
  thumbnail?: (id: string) => string
}

/** The open file lives in `?preview=<id>`, so Back closes it. */
export function withPreview(prev: URLSearchParams, id: string | null): URLSearchParams {
  const next = new URLSearchParams(prev)
  if (id) next.set('preview', id)
  else next.delete('preview')
  return next
}

export const ownSource: MediaSource = { raw: rawUrl, download: downloadUrl, media: ownMedia, thumbnail: thumbnailUrl }

export type MediaKind = 'image' | 'audio' | 'video' | 'pdf' | 'markdown'

const MARKDOWN_EXT = new Set(['.md', '.markdown'])

/** The preview kind of a file, or null when it has no in-browser preview (it is downloaded instead). */
export function mediaKind(item: Pick<FileItem, 'file_type' | 'name' | 'mime_type'>): MediaKind | null {
  if (item.file_type === 'file' && MARKDOWN_EXT.has(splitName(item).ext.toLowerCase())) return 'markdown'
  const kind = kindOf(item)
  return kind === 'image' || kind === 'audio' || kind === 'video' || kind === 'pdf' ? kind : null
}

/** What the preview steps through: the files of the same kind in display order (images, songs, videos, documents). */
export function galleryOf<T extends Pick<FileItem, 'id' | 'file_type' | 'name' | 'mime_type'>>(items: readonly T[], current: T): T[] {
  const kind = mediaKind(current)
  return items.filter((item) => mediaKind(item) === kind)
}

/** The id `delta` steps from `id`, wrapping around at both ends; null when there is nothing else to show. */
export function neighbor(ids: readonly string[], id: string, delta: number): string | null {
  const index = ids.indexOf(id)
  if (index < 0 || ids.length < 2) return null
  return ids[(((index + delta) % ids.length) + ids.length) % ids.length]
}

const SWIPE_MIN = 50

/** A horizontal swipe moves through the gallery (left = next); mostly vertical or short drags do nothing. */
export function swipeDelta(dx: number, dy: number): 1 | -1 | null {
  if (Math.abs(dx) < SWIPE_MIN || Math.abs(dx) < Math.abs(dy) * 1.5) return null
  return dx < 0 ? 1 : -1
}

/** The slice of thumbnails to render around the current one, so a folder of thousands of photos stays light. */
export function stripWindow(length: number, index: number, radius: number): { from: number; to: number } {
  const size = radius * 2 + 1
  const from = Math.max(0, Math.min(index - radius, length - size))
  return { from, to: Math.min(length, from + size) }
}

export const ZOOM_MIN = 0.5
export const ZOOM_MAX = 4
const ZOOM_STEP = 1.25

/** One zoom step in or out from `zoom`, kept within the allowed range and rounded so repeated steps stay tidy. */
export function stepZoom(zoom: number, direction: 1 | -1): number {
  const next = direction === 1 ? zoom * ZOOM_STEP : zoom / ZOOM_STEP
  return Math.round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next)) * 100) / 100
}

/** The page being read: the last one whose top edge is above `probe` (a y offset inside the scroller). */
export function currentPage(tops: readonly number[], probe: number): number {
  let page = 1
  for (let i = 0; i < tops.length; i++) if (tops[i] <= probe) page = i + 1
  return page
}
