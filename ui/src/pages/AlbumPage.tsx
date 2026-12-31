import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { deleteAlbum, getAlbum, reorderAlbum, setAlbumCover, updateAlbum, type Album } from '../api/collections'
import { errorKey } from '../api/errors'
import type { Photo } from '../api/photos'
import { ArrangeGrid } from '../collections/ArrangeGrid'
import { AlbumNameDialog } from '../collections/AlbumNameDialog'
import { CollectionFrame, Crumb } from '../collections/CollectionFrame'
import { PickPhotosDialog } from '../collections/PickPhotosDialog'
import { SmartAlbumDialog } from '../collections/SmartAlbumDialog'
import { useLoad } from '../collections/useLoad'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Icon } from '../components/Icon'
import type { Anchor } from '../components/floating'
import { Menu } from '../components/Menu'
import { LoadError } from '../components/StateView'
import { INTL_TAGS } from '../i18n/locale'
import { useI18n } from '../i18n/useI18n'
import { useAlbumStream } from '../photos/useAlbumStream'
import { usePhotoStream, type PhotoStream } from '../photos/usePhotoStream'
import { Wall } from '../photos/Wall'
import { useOnline } from '../shell/useOnline'
import { useToast } from '../toast/useToast'
import { usePageTitle } from '../shell/usePageTitle'

const ALBUMS = '/photos/albums'

/** First and last day of what the stream holds (days are newest first; a flat album is scanned). */
function dateRange(stream: PhotoStream, flat: boolean): [string, string] | null {
  const dates = flat ? [...stream.photoById.values()].map((p) => p.taken_at.slice(0, 10)).sort() : stream.days.map((d) => d.date).sort()
  return dates.length > 0 ? [dates[0], dates[dates.length - 1]] : null
}

type Dialogs = 'rename' | 'edit' | 'delete' | 'pick' | null

function AlbumWall({ album, stream, reloadAlbum }: { album: Album; stream: PhotoStream; reloadAlbum: () => void }) {
  const { t, tn, locale } = useI18n()
  const online = useOnline()
  const toast = useToast()
  const navigate = useNavigate()
  usePageTitle(album.name)
  const manual = album.kind === 'album'
  const [arranging, setArranging] = useState(false)
  const [dialog, setDialog] = useState<Dialogs>(null)
  const [menu, setMenu] = useState<Anchor | null>(null)
  const total = stream.days.reduce((n, d) => n + d.count, 0)
  const range = useMemo(() => dateRange(stream, manual), [stream, manual])
  const inAlbum = useMemo(() => new Set(stream.photoById.keys()), [stream.photoById])

  const format = new Intl.DateTimeFormat(INTL_TAGS[locale], { dateStyle: 'medium', timeZone: 'UTC' })
  const parts = [tn('photos.count', total)]
  if (range) parts.push(`${format.format(Date.parse(range[0]))} – ${format.format(Date.parse(range[1]))}`)
  if (!manual) parts.push(t('sm.updates'))

  const resetCover = () =>
    setAlbumCover(album.id, null).then(() => {
      toast({ text: t('al.cover_set') })
      reloadAlbum()
    }, (cause: unknown) => toast({ text: t(errorKey(cause)) }))

  const crumb = <Crumb to={ALBUMS} label={t('nav.albums')} />
  // One header block, also while arranging: entering a mode moves nothing.
  const header = (
    <header className="dhead dhead-fixed">
      <h1>{album.name}</h1>
      <p>{parts.join(' · ')}</p>
      {!manual && <p className="note">{t('sm.cant_edit')}</p>}
    </header>
  )

  if (arranging) {
    const persist = (next: Photo[]) =>
      reorderAlbum(album.id, next.map((p) => p.id)).then(
        () => stream.reload(),
        (cause: unknown) => {
          toast({ text: t(errorKey(cause)) })
          stream.reload()
        },
      )
    return (
      <CollectionFrame
        lead={crumb}
        actions={
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              setArranging(false)
              stream.reload()
            }}
          >
            {t('photos.done')}
          </button>
        }
      >
        {header}
        <ArrangeGrid photos={[...stream.photoById.values()]} onChange={(next) => void persist(next)} />
      </CollectionFrame>
    )
  }

  const openMenu = (event: React.MouseEvent<HTMLButtonElement>) => {
    setMenu(event.currentTarget)
  }

  return (
    <>
      <Wall
        stream={stream}
        scope="album"
        album={album}
        onChanged={reloadAlbum}
        lead={crumb}
        header={header}
        extra={
          <>
            {manual && (
              <button type="button" className="btn tint" disabled={!online} aria-label={t('al.add_photos')} onClick={() => setDialog('pick')}>
                <Icon name="plus" size={18} />
                <span className="btn-label">{t('al.add_photos')}</span>
              </button>
            )}
            {!manual && (
              <button type="button" className="btn tint" disabled={!online} aria-label={t('sm.edit')} onClick={() => setDialog('edit')}>
                <Icon name="sliders" size={18} />
                <span className="btn-label">{t('sm.edit')}</span>
              </button>
            )}
            {manual && total > 1 && (
              <button type="button" className="btn plain" disabled={!online} aria-label={t('al.arrange')} onClick={() => setArranging(true)}>
                <Icon name="grip" size={18} />
                <span className="btn-label">{t('al.arrange')}</span>
              </button>
            )}
            <button type="button" className="ibtn" aria-label={t('photos.more')} aria-haspopup="menu" onClick={openMenu}>
              <Icon name="more" size={20} />
            </button>
          </>
        }
        empty={manual ? { icon: 'albums', title: t('al.empty_album_title'), text: t('al.empty_album_text') } : { icon: 'sliders', title: t('coll.empty_title'), text: t('sm.matches_none') }}
      />
      {menu && (
        <Menu
          anchor={menu}
          label={t('photos.more')}
          onClose={() => setMenu(null)}
          items={[
            { label: t('al.rename'), icon: 'edit', disabled: !online, onSelect: () => setDialog('rename') },
            ...(manual && total > 0 ? [{ label: t('al.reset_cover'), icon: 'image' as const, disabled: !online, onSelect: resetCover }] : []),
            ...(manual ? [] : [{ label: t('sm.edit'), icon: 'sliders' as const, disabled: !online, onSelect: () => setDialog('edit') }]),
            { label: t('al.delete'), icon: 'trash', danger: true, separated: true, disabled: !online, onSelect: () => setDialog('delete') },
          ]}
        />
      )}
      {dialog === 'pick' && <PickPhotosDialog album={album} inAlbum={inAlbum} onClose={() => setDialog(null)} onAdded={() => stream.reload()} />}
      {dialog === 'rename' && (
        <AlbumNameDialog
          title="al.rename_title"
          submitLabel="sm.save"
          initial={album.name}
          onClose={() => setDialog(null)}
          onSubmit={async (name) => {
            await updateAlbum(album.id, { name })
            reloadAlbum()
          }}
        />
      )}
      {dialog === 'edit' && <SmartAlbumDialog album={album} onClose={() => setDialog(null)} onSaved={reloadAlbum} />}
      {dialog === 'delete' && (
        <ConfirmDialog
          title={t('al.delete_title', { name: album.name })}
          text={t('al.delete_text')}
          confirmLabel={t('al.delete_btn')}
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            try {
              await deleteAlbum(album.id)
              toast({ text: t('al.deleted', { name: album.name }) })
              void navigate(ALBUMS, { replace: true })
            } catch (cause) {
              toast({ text: t(errorKey(cause)) })
            }
          }}
        />
      )}
    </>
  )
}

function ManualAlbum({ album, reloadAlbum }: { album: Album; reloadAlbum: () => void }) {
  const stream = useAlbumStream(album.id)
  return <AlbumWall album={album} stream={stream} reloadAlbum={reloadAlbum} />
}

function SmartAlbum({ album, reloadAlbum }: { album: Album; reloadAlbum: () => void }) {
  const stream = usePhotoStream({ album: album.id })
  return <AlbumWall album={album} stream={stream} reloadAlbum={reloadAlbum} />
}

function AlbumLoader({ id }: { id: string }) {
  const { t } = useI18n()
  const { state, reload } = useLoad((signal) => getAlbum(id, signal), true)
  if (state.status === 'ready') {
    const { data } = state
    // A smart album's conditions are read when it opens: new conditions are a new wall.
    return data.kind === 'album' ? <ManualAlbum album={data} reloadAlbum={reload} /> : <SmartAlbum key={JSON.stringify(data.filter)} album={data} reloadAlbum={reload} />
  }
  return (
    <CollectionFrame lead={<Crumb to={ALBUMS} label={t('nav.albums')} />}>
      {state.status === 'error' ? <LoadError error={state.error} onRetry={reload} /> : <p className="hint" role="status">{t('al.loading')}</p>}
    </CollectionFrame>
  )
}

/** One album: manual (own order, arrange, add) or smart (by date, conditions editable). */
export function AlbumPage() {
  const id = useParams().id ?? ''
  return <AlbumLoader key={id} id={id} />
}
