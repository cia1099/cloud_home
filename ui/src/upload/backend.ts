import { api, ApiError } from '../api/client'
import { addFavorites, addToAlbum, createAlbum, listAlbums } from '../api/collections'
import { createFolder, listFolder } from '../api/files'
import { uploadFile } from '../api/upload'
import { getUsage } from '../api/usage'
import { sameContent } from './content'
import type { Backend } from './store'

export const boxBackend: Backend = {
  list: (parentId) => listFolder(parentId),
  createFolder,
  sameContent,
  upload: uploadFile,
  albums: () => listAlbums(),
  createAlbum: (name) => createAlbum(name),
  addToAlbum,
  addFavorites,
  limit: () => getUsage().then((usage) => usage.max_upload_bytes),
  async probe() {
    try {
      await api('/health')
      return (await getUsage()).drive_available ? 'ok' : 'drive'
    } catch (cause) {
      return cause instanceof ApiError && cause.code === 'DRIVE_UNAVAILABLE' ? 'drive' : 'gone'
    }
  },
  online: () => navigator.onLine,
}
