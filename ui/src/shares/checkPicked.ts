import { checkDownload } from '../api/download'
import { receivedDownloadUrl, type ReceivedShare } from '../api/shares'
import { isGone } from './useSharedFolder'

/** Why the box will not hand out an item: a folder with no files in it, or a share that changed since the list was read. */
export interface Refused {
  item: ReceivedShare
  reason: 'empty' | 'gone'
}

/** Checks running at once. */
const CONCURRENCY = 4

/**
 * Asks for every picked item before any is saved: a refused one must not be requested, or the browser saves the error
 * answer as a file. Throws when the box cannot be asked, so that nothing starts.
 */
export async function checkPicked(items: readonly ReceivedShare[]): Promise<{ passed: ReceivedShare[]; refused: Refused[] }> {
  const reasons = new Array<Refused['reason'] | undefined>(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const index = next++
      const item = items[index]
      try {
        await checkDownload(receivedDownloadUrl(item.id, item.file_id))
      } catch (error) {
        if (!isGone(error)) throw error
        // 400 is the answer for a folder with no files; anything else means the share is not there as listed.
        reasons[index] = error.status === 400 ? 'empty' : 'gone'
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker))
  return {
    passed: items.filter((_, index) => reasons[index] === undefined),
    refused: items.flatMap((item, index) => {
      const reason = reasons[index]
      return reason ? [{ item, reason }] : []
    }),
  }
}
