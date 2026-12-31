import { api, ApiError } from '../api/client'
import { createFolder, listFolder } from '../api/files'
import { uploadFile } from '../api/upload'
import { getUsage } from '../api/usage'
import type { Backend } from './store'

export const boxBackend: Backend = {
  list: (parentId) => listFolder(parentId),
  createFolder,
  upload: uploadFile,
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
