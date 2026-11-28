import { api } from './client'

/** One image of the signed-in account from `GET /photos`. `width`/`height` are null for formats the server cannot decode (HEIC, AVIF). */
export interface Photo {
  id: string
  name: string
  mime_type: string | null
  size_bytes: number
  /** The folder the file is in; null for the drive root. */
  folder_id: string | null
  folder_path: string
  width: number | null
  height: number | null
  /** UTC, `YYYY-MM-DDTHH:MM:SSZ`: EXIF date taken, else modified time, else upload time. */
  taken_at: string
  taken_source: 'exif' | 'mtime' | 'upload'
}

/** Photos per day over the whole library, newest day first; lets the client size the scroll area without loading pages. */
export interface TimelineDay {
  date: string
  count: number
}

interface PhotoPage {
  items: Photo[]
  next_cursor: string | null
}

export const PHOTO_PAGE_SIZE = 500

export const fetchTimeline = (signal?: AbortSignal) => api<{ days: TimelineDay[] }>('/photos/timeline', { signal }).then((r) => r.days)

/** Every photo from `from` to `to` (inclusive `YYYY-MM-DD`, UTC days), following the cursor pages. */
export async function fetchPhotoRange(from: string, to: string, signal?: AbortSignal): Promise<Photo[]> {
  const photos: Photo[] = []
  let cursor: string | null = null
  do {
    const params = new URLSearchParams({ from, to, limit: String(PHOTO_PAGE_SIZE) })
    if (cursor) params.set('cursor', cursor)
    const page: PhotoPage = await api<PhotoPage>(`/photos?${params}`, { signal })
    photos.push(...page.items)
    cursor = page.next_cursor
  } while (cursor)
  return photos
}

/** The calendar day (UTC) a photo belongs to, the same bucket the timeline counts. */
export const dayOf = (photo: Pick<Photo, 'taken_at'>): string => photo.taken_at.slice(0, 10)
