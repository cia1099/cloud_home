import { useCallback } from 'react'
import { setFolderColor, type FileItem } from '../api/files'
import { useI18n } from '../i18n/useI18n'
import { useToast } from '../toast/useToast'
import type { PickerValue } from './ColorPicker'
import { COLOR_NAME_KEY, folderColorOf, type FolderColor } from './folderColor'

/**
 * Colours folders and tells the person: a toast with Undo (restores the previous colour) or an error toast.
 * Resolves to true only when every folder was changed, so the picker knows whether to keep its check mark.
 */
export function useFolderColor(refresh: () => void) {
  const { t } = useI18n()
  const toast = useToast()

  return useCallback(
    async (folders: readonly FileItem[], color: FolderColor | null, previous: PickerValue): Promise<boolean> => {
      const results = await Promise.allSettled(folders.map((folder) => setFolderColor(folder.id, color)))
      const failed = results.some((result) => result.status === 'rejected')
      refresh()
      if (failed) {
        toast({ text: t('fc.fail') })
        return false
      }
      toast({
        text: color ? t('fc.set', { c: t(COLOR_NAME_KEY[color]) }) : t('fc.cleared'),
        action: {
          label: t('files.undo'),
          run: () => {
            Promise.all(folders.map((folder) => setFolderColor(folder.id, previous === 'mixed' ? folderColorOf(folder.color) : previous)))
              .catch(() => toast({ text: t('fc.fail') }))
              .finally(refresh)
          },
        },
      })
      return true
    },
    [refresh, toast, t],
  )
}
