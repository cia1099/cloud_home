import { api } from './client'
import type { FileItem } from './files'
import type { ProviderChoice } from './maps'
import type { Category, Photo, PhotoFilter } from './photos'

/** The saved conditions of a smart album (at least one); the same names as the photo filters. */
export type SmartFilter = Pick<PhotoFilter, 'from' | 'to' | 'camera' | 'place' | 'category' | 'folder' | 'favorite'>

export interface Album {
  id: string
  name: string
  kind: 'album' | 'smart'
  /** Visible photos only: not trashed, not in a hidden folder. */
  item_count: number
  cover_file_id: string | null
  filter: SmartFilter | null
}

const albumPath = (id: string) => `/photos/albums/${encodeURIComponent(id)}`

export const listAlbums = (signal?: AbortSignal) => api<Album[]>('/photos/albums', { signal })
export const getAlbum = (id: string, signal?: AbortSignal) => api<Album>(albumPath(id), { signal })
export const createAlbum = (name: string, filter?: SmartFilter) => api<Album>('/photos/albums', { method: 'POST', body: filter ? { name, filter } : { name } })
export const updateAlbum = (id: string, change: { name?: string; filter?: SmartFilter }) => api<Album>(albumPath(id), { method: 'PATCH', body: change })
export const deleteAlbum = (id: string) => api<void>(albumPath(id), { method: 'DELETE' })

/** Adds photos to the end of a manual album; the ones already in it are ignored (`changed` counts the new ones). */
export const addToAlbum = (id: string, fileIds: readonly string[]) => api<{ changed: number }>(`${albumPath(id)}/items`, { method: 'POST', body: { file_ids: fileIds } })
export const removeFromAlbum = (id: string, fileIds: readonly string[]) => api<{ changed: number }>(`${albumPath(id)}/items`, { method: 'DELETE', body: { file_ids: fileIds } })
/** The given photos go first, in this order; the rest keep their relative order. */
export const reorderAlbum = (id: string, fileIds: readonly string[]) => api<void>(`${albumPath(id)}/order`, { method: 'PUT', body: { file_ids: fileIds } })
/** `null` goes back to the first photo. */
export const setAlbumCover = (id: string, fileId: string | null) => api<void>(`${albumPath(id)}/cover`, { method: 'PUT', body: { file_id: fileId } })

export const addFavorites = (fileIds: readonly string[]) => api<{ changed: number }>('/photos/favorites', { method: 'POST', body: { file_ids: fileIds } })
export const removeFavorites = (fileIds: readonly string[]) => api<{ changed: number }>('/photos/favorites', { method: 'DELETE', body: { file_ids: fileIds } })
export const hidePhotos = (fileIds: readonly string[]) => api<{ changed: number }>('/photos/hidden', { method: 'POST', body: { file_ids: fileIds } })
export const unhidePhotos = (fileIds: readonly string[]) => api<{ changed: number }>('/photos/hidden', { method: 'DELETE', body: { file_ids: fileIds } })

/** Hides a folder (and its subfolders) from every Photos view; the files stay in Drive. */
export const hideFolderFromPhotos = (folderId: string, hidden: boolean) =>
  api<FileItem & { hide_from_photos: boolean }>(`/folders/${encodeURIComponent(folderId)}/hide-from-photos`, { method: 'PUT', body: { hidden } })

export interface ExploreEntry {
  name: string
  count: number
  cover_file_id: string
}

export interface ExploreFolder {
  /** null = the top level of the drive. */
  folder_id: string | null
  path: string
  count: number
  cover_file_id: string
}

export interface Explore {
  categories: (ExploreEntry & { name: Category })[]
  cameras: ExploreEntry[]
  places: ExploreEntry[]
  folders: ExploreFolder[]
  /** Photos whose camera and place have not been read yet; above 0 the lists are still filling. */
  pending: number
}

export const fetchExplore = (signal?: AbortSignal) => api<Explore>('/photos/explore', { signal })

export interface DuplicateGroup {
  size_bytes: number
  wasted_bytes: number
  /** Earliest taken first. */
  items: Photo[]
}

/** The server returns at most this many groups. */
export const DUPLICATE_GROUP_CAP = 200

export const fetchDuplicates = (signal?: AbortSignal) => api<{ groups: DuplicateGroup[] }>('/photos/duplicates', { signal }).then((r) => r.groups)
export const fetchLargest = (limit: number, signal?: AbortSignal) => api<Photo[]>(`/photos/largest?limit=${limit}`, { signal })

export interface PhotosSettings {
  organize_by_month: boolean
  /** The `Photos` folder at the drive root; null until the first upload creates it. */
  folder_id: string | null
  /** The account's map provider choice. */
  maps_provider: ProviderChoice
}

export const getPhotosSettings = (signal?: AbortSignal) => api<PhotosSettings>('/me/photos-settings', { signal })
export const setMapsProvider = (maps_provider: ProviderChoice) => api<PhotosSettings>('/me/photos-settings', { method: 'PATCH', body: { maps_provider } })
export const setOrganizeByMonth = (organize_by_month: boolean) => api<PhotosSettings>('/me/photos-settings', { method: 'PATCH', body: { organize_by_month } })

export interface TrashedRef {
  id: string
  parent_id: string | null
  trash_id: string
}

/** Moves files to the trash in one transaction; restoring each `trash_id` undoes it. */
export const batchTrash = (ids: readonly string[]) => api<{ items: TrashedRef[] }>('/files/batch-delete', { method: 'POST', body: { ids } }).then((r) => r.items)
