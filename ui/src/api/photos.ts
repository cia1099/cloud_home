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
  /** UTC, `YYYY-MM-DDTHH:MM:SSZ`: the date given with the upload or the EXIF date taken, else modified time, else upload time. */
  taken_at: string
  taken_source: 'exif' | 'mtime' | 'upload' | 'import'
  favorite: boolean
  /** Hidden individually; only true in the Hidden view and inside manual albums. */
  hidden: boolean
  /** Read in the background after the upload: null until then. */
  camera: string | null
  /** `Paris, FR`: always English, the value of the `place` filter. */
  place: string | null
  /** The city in the UI language (the server follows `Accept-Language`); null with `place`. */
  place_name: string | null
  gps: Gps | null
  animated: boolean
}

/** EXIF coordinates, WGS-84. The GCJ-02 pair is set only for mainland China: road maps there (AMap, Google) need it, satellite imagery does not. */
export interface Gps {
  latitude: number
  longitude: number
  gcj02_latitude: number | null
  gcj02_longitude: number | null
}

/** Photos per day over the whole library, newest day first; lets the client size the scroll area without loading pages. */
export interface TimelineDay {
  date: string
  count: number
}

export const CATEGORIES = ['on_this_day', 'screenshots', 'panoramas', 'animated', 'large'] as const
export type Category = (typeof CATEGORIES)[number]

/** The filters `GET /photos`, `/photos/timeline` and `/photos/count` share. With `album` the other filters are ignored by the server. */
export interface PhotoFilter {
  /** `YYYY-MM-DD`, UTC days, inclusive. */
  from?: string
  to?: string
  camera?: string
  place?: string
  /** Two-letter country code: every city of it. */
  country?: string
  category?: Category
  /** A folder id; includes its subfolders. */
  folder?: string
  favorite?: boolean
  hidden?: 'only'
  album?: string
  /** Only photos without a place (no GPS, nothing near, or not read yet). */
  no_place?: boolean
}

interface PhotoPage {
  items: Photo[]
  next_cursor: string | null
}

export const PHOTO_PAGE_SIZE = 500

/** The query string of a filter, in a stable order (it doubles as a cache key). */
export function filterParams(filter: PhotoFilter): URLSearchParams {
  const params = new URLSearchParams()
  const { favorite, no_place, ...text } = filter
  for (const [key, value] of Object.entries(text).sort(([a], [b]) => a.localeCompare(b))) if (value) params.set(key, value)
  if (favorite) params.set('favorite', 'true')
  if (no_place) params.set('no_place', 'true')
  return params
}

export const fetchTimeline = (filter: PhotoFilter, signal?: AbortSignal) => api<{ days: TimelineDay[] }>(`/photos/timeline?${filterParams(filter)}`, { signal }).then((r) => r.days)

export const fetchPhotoCount = (filter: PhotoFilter, signal?: AbortSignal) => api<{ total: number }>(`/photos/count?${filterParams(filter)}`, { signal }).then((r) => r.total)

/** One page of photos in the server's order (the album's own order for a manual album); `next` is null at the end. */
export async function fetchPhotoPage(filter: PhotoFilter, cursor: string | null, limit: number, signal?: AbortSignal): Promise<{ items: Photo[]; next: string | null }> {
  const params = filterParams(filter)
  params.set('limit', String(limit))
  if (cursor) params.set('cursor', cursor)
  const page = await api<PhotoPage>(`/photos?${params}`, { signal })
  return { items: page.items, next: page.next_cursor }
}

/** Every photo of the filter, following the cursor pages. */
export async function fetchAllPhotos(filter: PhotoFilter, signal?: AbortSignal): Promise<Photo[]> {
  const photos: Photo[] = []
  let cursor: string | null = null
  do {
    const page: { items: Photo[]; next: string | null } = await fetchPhotoPage(filter, cursor, PHOTO_PAGE_SIZE, signal)
    photos.push(...page.items)
    cursor = page.next
  } while (cursor)
  return photos
}

/** Every photo of the filter from `from` to `to` (inclusive `YYYY-MM-DD`, UTC days). */
export const fetchPhotoRange = (filter: PhotoFilter, from: string, to: string, signal?: AbortSignal): Promise<Photo[]> => fetchAllPhotos({ ...filter, from, to }, signal)

/** The calendar day (UTC) a photo belongs to, the same bucket the timeline counts. */
export const dayOf = (photo: Pick<Photo, 'taken_at'>): string => photo.taken_at.slice(0, 10)

interface PlaceCity {
  name: string
  /** `Paris, FR`: the value of the `place` filter. */
  place: string
  count: number
}

interface PlaceCountry {
  /** Two-letter code, the value of the `country` filter. */
  country: string
  count: number
  cities: PlaceCity[]
}

/** `GET /photos/places`: countries and their cities by photo count, and the photos without a place. */
export interface Places {
  countries: PlaceCountry[]
  no_location: { count: number } | null
}

export const fetchPlaces = (filter: PhotoFilter, signal?: AbortSignal) => api<Places>(`/photos/places?${filterParams(filter)}`, { signal })

/** One geotagged photo of `GET /photos/map`. */
export interface MapPoint {
  id: string
  gps: Gps
  taken_at: string
}

/** A WGS-84 rectangle on the map. `west > east` means it crosses the antimeridian (180 degrees). */
export interface Bounds {
  south: number
  west: number
  north: number
  east: number
}

/**
 * One page of the geotagged photos inside `bounds` (`GET /photos?bbox=west,south,east,north`), the account's own, in
 * the same order and paging as the whole library (newest first). Rows of the Map split view's grid.
 */
export async function fetchAreaPage(bounds: Bounds, cursor: string | null, limit: number, signal?: AbortSignal): Promise<{ items: Photo[]; next: string | null }> {
  const params = new URLSearchParams({ bbox: [bounds.west, bounds.south, bounds.east, bounds.north].join(','), limit: String(limit) })
  if (cursor) params.set('cursor', cursor)
  const page = await api<PhotoPage>(`/photos?${params}`, { signal })
  return { items: page.items, next: page.next_cursor }
}

/** The coordinates of up to 20,000 geotagged photos, newest first. */
export const fetchMapPoints = (filter: PhotoFilter, signal?: AbortSignal) => api<{ points: MapPoint[] }>(`/photos/map?${filterParams(filter)}`, { signal }).then((r) => r.points)
