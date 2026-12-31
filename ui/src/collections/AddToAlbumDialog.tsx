import { useState } from 'react'
import { useNavigate } from 'react-router'
import { thumbnailUrl } from '../api/files'
import { addToAlbum, createAlbum, listAlbums, type Album } from '../api/collections'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icon'
import { LoadError } from '../components/StateView'
import { useI18n } from '../i18n/useI18n'
import { useToast } from '../toast/useToast'
import { AlbumNameDialog } from './AlbumNameDialog'
import { albumPath } from './paths'
import { useLoad } from './useLoad'

/** "Add to Album": pick a manual album (or make a new one) for the given photos. The files never move. `onAdded` runs only when the photos went in, not when the dialog is cancelled. */
export function AddToAlbumDialog({ ids, onAdded, onClose }: { ids: readonly string[]; onAdded: () => void; onClose: () => void }) {
  const { t, tn } = useI18n()
  const toast = useToast()
  const navigate = useNavigate()
  const { state, reload } = useLoad(listAlbums)
  const [creating, setCreating] = useState(false)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)

  const done = (album: Album, changed: number) => {
    onAdded()
    onClose()
    toast(
      changed === 0
        ? { text: t('al.already', { name: album.name }) }
        : { text: tn('al.added', changed, { name: album.name }), action: { label: t('al.show_album'), run: () => void navigate(albumPath(album.id)) } },
    )
  }

  const add = async (album: Album) => {
    setBusy(true)
    setFailed(false)
    try {
      done(album, (await addToAlbum(album.id, ids)).changed)
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  if (creating) {
    return (
      <AlbumNameDialog
        title="al.new"
        submitLabel="al.create"
        initial=""
        selected={ids.length}
        onClose={() => setCreating(false)}
        onSubmit={async (name) => {
          const album = await createAlbum(name)
          await addToAlbum(album.id, ids)
          onAdded()
          onClose()
          void navigate(albumPath(album.id))
        }}
      />
    )
  }

  const albums = state.status === 'ready' ? state.data.filter((album) => album.kind === 'album') : []
  return (
    <Dialog title={t('al.picker_title')} onClose={onClose}>
      {state.status === 'loading' && <p className="hint" role="status">{t('al.loading')}</p>}
      {state.status === 'error' && <LoadError error={state.error} onRetry={reload} />}
      {state.status === 'ready' && (
        <div className="picker apick">
          <button type="button" className="picker-row" onClick={() => setCreating(true)}>
            <span className="apick-th new" aria-hidden="true">
              <Icon name="plus" size={20} />
            </span>
            <span className="picker-name">{t('al.new_menu')}</span>
          </button>
          {albums.map((album) => (
            <button key={album.id} type="button" className="picker-row" disabled={busy} onClick={() => void add(album)}>
              <span className="apick-th" aria-hidden="true" style={album.cover_file_id ? { backgroundImage: `url(${thumbnailUrl(album.cover_file_id, 128)})` } : undefined}>
                {!album.cover_file_id && <Icon name="image" size={20} />}
              </span>
              <span className="picker-name">
                {album.name}
                <small>{tn('photos.count', album.item_count)}</small>
              </span>
            </button>
          ))}
        </div>
      )}
      {failed && (
        <p className="hint err" role="alert">
          <Icon name="alert" size={14} />
          {t('al.picker_fail')}
        </p>
      )}
      <p className="hint">{t('al.picker_smart_note')}</p>
      <div className="row-end">
        <button type="button" className="btn plain" onClick={onClose}>
          {t('files.cancel')}
        </button>
      </div>
    </Dialog>
  )
}
