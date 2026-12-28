import { publicMedia, receivedMedia } from '../api/media'
import { listPublicFolder, listReceivedFolder, publicFileUrl, publicThumbnailUrl, receivedDownloadUrl, receivedRawUrl, receivedThumbnailUrl, type FolderListing } from '../api/shares'
import type { MediaSource } from '../preview/model'

/** Where a shared folder and the files in it come from. */
export interface SharedSource extends MediaSource {
  /** The shared folder itself (`null`) or one below it. */
  list: (folderId: string | null, signal?: AbortSignal) => Promise<FolderListing>
}

/** A public link: no session. The download address also serves the preview. */
export const publicSource = (token: string): SharedSource => ({
  list: (folderId, signal) => listPublicFolder(token, folderId, signal),
  raw: (id) => publicFileUrl(token, id),
  download: (id) => publicFileUrl(token, id),
  media: (id) => publicMedia(token, id),
  thumbnail: (id) => publicThumbnailUrl(token, id),
})

/** Something shared with the signed-in user. */
export const receivedSource = (shareId: string): SharedSource => ({
  list: (folderId, signal) => listReceivedFolder(shareId, folderId, signal),
  raw: (id) => receivedRawUrl(shareId, id),
  download: (id) => receivedDownloadUrl(shareId, id),
  media: (id) => receivedMedia(shareId, id),
  thumbnail: (id) => receivedThumbnailUrl(shareId, id),
})
