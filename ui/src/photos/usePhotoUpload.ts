import { useCallback } from 'react'
import { errorKey } from '../api/errors'
import { useI18n } from '../i18n/useI18n'
import { recognise } from '../takeout/library'
import { useToast } from '../toast/useToast'
import { droppedName, readDropped, takeDropped, type Collected, type Picked } from '../upload/collect'
import { useUploadStore } from '../upload/useUpload'
import { onlyImages, photosDestinations } from './upload'

/**
 * What Photos does with files: images are uploaded into `Photos`; a dropped Google Photos export, and any folder chosen
 * for an import, is offered as an import instead (design/import-spec.md section 3).
 */
export function usePhotoUpload() {
  const { t } = useI18n()
  const toast = useToast()
  const uploads = useUploadStore()
  const fail = useCallback((cause: unknown) => toast({ text: t(errorKey(cause)) }), [toast, t])

  const uploadImages = useCallback(
    (picked: Picked[]) => {
      const { images, skipped } = onlyImages(picked)
      if (skipped > 0) toast({ text: t('photos.drop.reject') })
      if (images.length === 0) return
      photosDestinations(images).then((destinations) => destinations.forEach((d) => uploads.add({ files: d.images, folders: [] }, { id: d.id, name: d.name })), fail)
    },
    [uploads, fail, toast, t],
  )

  return {
    uploadImages,
    /** Call inside the drop event. */
    takeDrop(items: DataTransferItemList) {
      const dropped = takeDropped(items)
      uploads
        .read(
          droppedName(dropped),
          (signal, onFound) => readDropped(dropped, signal, onFound),
          async (collected, signal) => {
            const kind = await recognise(collected, signal)
            signal.throwIfAborted()
            if (kind) uploads.offer(kind, collected)
            else uploadImages(collected.files)
          },
        )
        .catch(fail)
    },
    /** A folder chosen to be imported: whatever it holds, the person is asked before anything is sent. */
    takeFolder(collected: Collected) {
      uploads
        .read(
          collected.folders[0]?.[0] ?? null,
          async () => collected,
          async (chosen, signal) => {
            const kind = (await recognise(chosen, signal)) ?? 'import'
            signal.throwIfAborted()
            uploads.offer(kind, chosen)
          },
        )
        .catch(fail)
    },
  }
}
