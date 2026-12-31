import { accountHeader, ApiError } from '../api/client'
import { ensureOk } from '../api/download'
import { downloadUrl, type FileItem } from '../api/files'

/** Whether the box holds exactly these bytes under `item`. Both are read piece by piece, never as a whole. */
export async function sameContent(file: Blob, item: FileItem): Promise<boolean> {
  const lost = () => new ApiError(0, 'NETWORK', 'network error')
  const headers = accountHeader()
  const response = await ensureOk(
    await fetch(downloadUrl(item.id), { credentials: 'same-origin', headers }).catch(() => {
      throw lost()
    }),
  )
  const reader = (response.body as ReadableStream<Uint8Array>).getReader()
  let at = 0
  for (;;) {
    const { done, value } = await reader.read().catch(() => {
      throw lost()
    })
    if (done) return at === file.size
    // A file the browser cannot read is not the same: sending it then reports why.
    const mine = await file
      .slice(at, at + value.length)
      .arrayBuffer()
      .then((buffer) => new Uint8Array(buffer))
      .catch(() => null)
    if (mine?.length !== value.length || value.some((byte, i) => byte !== mine[i])) {
      void reader.cancel()
      return false
    }
    at += value.length
  }
}
