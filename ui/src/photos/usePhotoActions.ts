import { useMemo } from 'react'
import { addFavorites, addToAlbum, batchTrash, hidePhotos, removeFavorites, removeFromAlbum, unhidePhotos, type Album } from '../api/collections'
import { errorKey } from '../api/errors'
import type { Photo } from '../api/photos'
import { restoreTrashItem } from '../api/trash'
import { useI18n } from '../i18n/useI18n'
import { useToast } from '../toast/useToast'
import type { PhotoStream } from './usePhotoStream'

/** Which wall the photos are on; it decides which changes make a photo leave the wall. */
export type Scope = 'library' | 'favorites' | 'hidden' | 'filtered' | 'album'

export interface PhotoActions {
  trash: (targets: readonly Photo[]) => Promise<void>
  favorite: (targets: readonly Photo[], on: boolean) => Promise<void>
  hide: (targets: readonly Photo[], on: boolean) => Promise<void>
  removeFromAlbum: (targets: readonly Photo[]) => Promise<void>
}

const ids = (targets: readonly Photo[]) => targets.map((p) => p.id)

/** Whether turning a favorite on or off takes the photo off this wall. */
export const favoriteLeaves = (scope: Scope, on: boolean): boolean => scope === 'favorites' && !on
/** Whether hiding or unhiding takes the photo off this wall (a manual album keeps hidden photos, marked). */
export const hideLeaves = (scope: Scope, on: boolean): boolean => (on ? scope !== 'album' && scope !== 'hidden' : scope === 'hidden')

/**
 * The changes a person can make to photos on a wall (design/collections-spec.md sections 3 and 5). Each one
 * updates the wall at once, tells the server, and offers Undo in a toast instead of asking first.
 */
export function usePhotoActions(stream: PhotoStream, scope: Scope, album: Album | null, changed: () => void): PhotoActions {
  const { t, tn } = useI18n()
  const toast = useToast()
  const { remove, patch } = stream

  return useMemo(() => {
    const fail = (cause: unknown) => toast({ text: t(errorKey(cause)) })

    const trash = async (targets: readonly Photo[]) => {
      let refs
      try {
        refs = await batchTrash(ids(targets))
      } catch (cause) {
        fail(cause)
        return
      }
      remove(new Set(ids(targets)))
      changed()
      toast({
        text: tn('photos.trashed', targets.length),
        action: {
          label: t('files.undo'),
          run: () => void Promise.all(refs.map((ref) => restoreTrashItem(ref.trash_id))).catch(fail).finally(changed),
        },
      })
    }

    const favorite = async (targets: readonly Photo[], on: boolean, undo = true): Promise<void> => {
      const list = ids(targets)
      try {
        await (on ? addFavorites : removeFavorites)(list)
      } catch (cause) {
        fail(cause)
        return
      }
      patch(new Set(list), { favorite: on })
      if (favoriteLeaves(scope, on)) remove(new Set(list))
      changed()
      toast({
        text: tn(on ? 'fav.added' : 'fav.removed', targets.length),
        action: undo ? { label: t('files.undo'), run: () => void favorite(targets, !on, false) } : undefined,
      })
    }

    const hide = async (targets: readonly Photo[], on: boolean, undo = true): Promise<void> => {
      const list = ids(targets)
      try {
        await (on ? hidePhotos : unhidePhotos)(list)
      } catch (cause) {
        fail(cause)
        return
      }
      patch(new Set(list), { hidden: on })
      if (hideLeaves(scope, on)) remove(new Set(list))
      changed()
      toast({
        text: tn(on ? 'hid.hidden' : 'hid.unhidden', targets.length),
        action: undo ? { label: t('files.undo'), run: () => void hide(targets, !on, false) } : undefined,
      })
    }

    const removeMembers = async (targets: readonly Photo[]) => {
      if (!album) return
      try {
        await removeFromAlbum(album.id, ids(targets))
      } catch (cause) {
        fail(cause)
        return
      }
      remove(new Set(ids(targets)))
      changed()
      toast({
        text: tn('al.removed', targets.length, { name: album.name }),
        action: { label: t('files.undo'), run: () => void addToAlbum(album.id, ids(targets)).catch(fail).finally(changed) },
      })
    }

    return { trash, favorite, hide, removeFromAlbum: removeMembers }
  }, [t, tn, toast, remove, patch, scope, album, changed])
}
