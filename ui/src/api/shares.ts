import { api } from './client'
import type { FileItem } from './files'

export interface Person {
  id: string
  display_name: string
}

/** A share the signed-in user created. Targeted shares (`recipients` not empty) have no token. */
export interface Share {
  id: string
  file_id: string
  token: string | null
  recipients: Person[]
  expires_at: string | null
  access_count: number
  created_at: string
  is_active: boolean
}

/** A share addressed to the signed-in user. */
export interface ReceivedShare {
  id: string
  file_id: string
  name: string
  file_type: 'file' | 'folder'
  mime_type: string | null
  size_bytes: number
  child_count: number | null
  /** The colour the signed-in user gave this folder (folders only). */
  color: string | null
  owner: Person
  created_at: string
  expires_at: string | null
  seen_at: string | null
}

export interface ShareRequest {
  file_id: string
  expires_at: string | null
  recipient_ids: string[]
}

export interface PublicShare {
  file_id: string
  name: string
  file_type: 'file' | 'folder'
  size_bytes: number
  mime_type: string | null
  shared_by: string
}

/** One folder of a shared folder: what is in it, and the way down to it from the shared one. */
export interface FolderListing {
  items: FileItem[]
  path: { id: string; name: string }[]
  /** Files below this folder, at any depth, and their size together. */
  file_count: number
  total_bytes: number
}

const enc = encodeURIComponent
const inFolder = (folderId: string | null) => (folderId ? `?parent_id=${enc(folderId)}` : '')

export const createShare = (request: ShareRequest) => api<Share>('/shares', { method: 'POST', body: request })

/** Live shares only: the server keeps revoked rows, the UI does not show them. */
export const listShares = (signal?: AbortSignal) =>
  api<{ items: Share[] }>('/shares', { signal }).then((r) => r.items.filter((share) => share.is_active))

export const revokeShare = (id: string) => api<void>(`/shares/${enc(id)}`, { method: 'DELETE' })

export const listReceived = (signal?: AbortSignal) => api<{ items: ReceivedShare[] }>('/shares/received', { signal }).then((r) => r.items)

export const markSeen = (id: string) => api<void>(`/shares/${enc(id)}/seen`, { method: 'POST' })

export const listDirectory = (signal?: AbortSignal) => api<{ items: Person[] }>('/users/directory', { signal }).then((r) => r.items)

export const getPublicShare = (token: string, signal?: AbortSignal) => api<PublicShare>(`/public/shares/${enc(token)}`, { signal })

export const listPublicFolder = (token: string, folderId: string | null, signal?: AbortSignal) => api<FolderListing>(`/public/shares/${enc(token)}/files${inFolder(folderId)}`, { signal })

export const listReceivedFolder = (shareId: string, folderId: string | null, signal?: AbortSignal) => api<FolderListing>(`/shares/received/${enc(shareId)}/files${inFolder(folderId)}`, { signal })

/** The shared item itself. */
export const publicDownloadUrl = (token: string) => `/api/v1/public/shares/${enc(token)}/download`

/** One file or folder (as an archive) inside a shared folder. */
export const publicFileUrl = (token: string, fileId: string) => `/api/v1/public/shares/${enc(token)}/files/${enc(fileId)}/download`

/** A small picture of an image inside a shared folder (the box allows 64, 128 and 256). */
export const publicThumbnailUrl = (token: string, fileId: string) => `/api/v1/public/shares/${enc(token)}/files/${enc(fileId)}/thumbnail?size=128`

export const receivedDownloadUrl = (shareId: string, fileId: string) => `/api/v1/shares/received/${enc(shareId)}/files/${enc(fileId)}/download`

/** Inline stream (Range supported) of a file shared with the signed-in user. */
export const receivedRawUrl = (shareId: string, fileId: string) => `/api/v1/shares/received/${enc(shareId)}/files/${enc(fileId)}/raw`

export const receivedThumbnailUrl = (shareId: string, fileId: string) => `/api/v1/shares/received/${enc(shareId)}/files/${enc(fileId)}/thumbnail?size=256`
