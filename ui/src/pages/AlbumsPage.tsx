import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { createAlbum, deleteAlbum, listAlbums, updateAlbum, type Album } from '../api/collections'
import { errorKey } from '../api/errors'
import { thumbnailUrl } from '../api/files'
import { albumPath } from '../collections/paths'
import { AlbumNameDialog } from '../collections/AlbumNameDialog'
import { CollectionFrame } from '../collections/CollectionFrame'
import { SmartAlbumDialog } from '../collections/SmartAlbumDialog'
import { useLoad } from '../collections/useLoad'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Icon } from '../components/Icon'
import { Menu, type MenuAnchor, type MenuItem } from '../components/Menu'
import { LoadError, StateView } from '../components/StateView'
import { useI18n } from '../i18n/useI18n'
import { useOnline } from '../shell/useOnline'
import { useToast } from '../toast/useToast'

function AlbumCard({ album, online, onMenu }: { album: Album; online: boolean; onMenu: (album: Album, at: MenuAnchor) => void }) {
  const { t, tn } = useI18n()
  return (
    <li className="acard-w">
      <Link className="acard" to={albumPath(album.id)}>
        <span className="stk">
          <span className="cv" style={album.cover_file_id ? { backgroundImage: `url(${thumbnailUrl(album.cover_file_id, 512)})` } : undefined}>
            {!album.cover_file_id && <Icon name="image" size={40} />}
            {album.kind === 'smart' && (
              <span className="badge">
                <Icon name="sliders" size={14} />
                {t('al.smart_badge')}
              </span>
            )}
          </span>
        </span>
        <span className="nm">{album.name}</span>
        <span className="ct">{tn('photos.count', album.item_count)}</span>
      </Link>
      <button
        type="button"
        className="more"
        aria-label={t('files.actions', { name: album.name })}
        aria-haspopup="menu"
        disabled={!online}
        onClick={(event) => {
          const at = event.currentTarget.getBoundingClientRect()
          onMenu(album, { x: at.right - 220, y: at.bottom + 6 })
        }}
      >
        <Icon name="more" size={18} />
      </button>
    </li>
  )
}

function AlbumsSkeleton() {
  const { t } = useI18n()
  return (
    <div className="agrid" role="status" aria-busy="true" aria-label={t('al.loading')}>
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="sk-card">
          <div className="a" />
          <div className="l" />
          <div className="l s" />
        </div>
      ))}
    </div>
  )
}

type Dialogs = { kind: 'new' } | { kind: 'new-smart' } | { kind: 'rename'; album: Album } | { kind: 'edit-smart'; album: Album } | { kind: 'delete'; album: Album }

/** Albums: manual ones and smart ones, each a stack of prints with its cover and count (R-078). */
export function AlbumsPage() {
  const { t } = useI18n()
  const online = useOnline()
  const toast = useToast()
  const navigate = useNavigate()
  const { state, reload } = useLoad(listAlbums, true)
  const [dialog, setDialog] = useState<Dialogs | null>(null)
  const [menu, setMenu] = useState<{ anchor: MenuAnchor; items: MenuItem[]; label: string } | null>(null)

  const openMenu = (album: Album, anchor: MenuAnchor) => {
    const items: MenuItem[] = [{ label: t('al.rename'), icon: 'edit', onSelect: () => setDialog({ kind: 'rename', album }) }]
    if (album.kind === 'smart') items.push({ label: t('sm.edit'), icon: 'sliders', onSelect: () => setDialog({ kind: 'edit-smart', album }) })
    items.push({ label: t('al.delete'), icon: 'trash', danger: true, separated: true, onSelect: () => setDialog({ kind: 'delete', album }) })
    setMenu({ anchor, items, label: t('files.actions', { name: album.name }) })
  }

  const openNew = (event: React.MouseEvent<HTMLButtonElement>) => {
    const at = event.currentTarget.getBoundingClientRect()
    setMenu({
      anchor: { x: at.right - 220, y: at.bottom + 6 },
      label: t('al.new'),
      items: [
        { label: t('al.new_menu'), icon: 'plus', onSelect: () => setDialog({ kind: 'new' }) },
        { label: t('al.new_smart'), icon: 'sliders', onSelect: () => setDialog({ kind: 'new-smart' }) },
      ],
    })
  }

  const albums = state.status === 'ready' ? state.data : []
  const manual = albums.filter((a) => a.kind === 'album')
  const smart = albums.filter((a) => a.kind === 'smart')
  const section = (title: string, list: Album[]) =>
    list.length > 0 && (
      <section className="sec" aria-label={title}>
        <div className="sec-h">
          <h2>{title}</h2>
        </div>
        <ul className="agrid">
          {list.map((album) => (
            <AlbumCard key={album.id} album={album} online={online} onMenu={openMenu} />
          ))}
        </ul>
      </section>
    )

  const newButton = (
    <button type="button" className="btn primary" aria-haspopup="menu" disabled={!online} onClick={openNew}>
      <Icon name="plus" size={18} />
      <span className="btn-label">{t('co.new')}</span>
      <Icon name="chevD" size={14} />
    </button>
  )

  let body
  if (state.status === 'loading') body = <AlbumsSkeleton />
  else if (state.status === 'error') body = <LoadError error={state.error} onRetry={reload} />
  else if (albums.length === 0) {
    body = (
      <StateView icon="albums" title={t('al.empty_title')} text={t('al.empty_text')}>
        <button type="button" className="btn primary" disabled={!online} onClick={() => setDialog({ kind: 'new' })}>
          {t('al.new')}
        </button>
      </StateView>
    )
  } else
    body = (
      <>
        {section(t('al.mine'), manual)}
        {section(t('al.smart'), smart)}
      </>
    )

  return (
    <CollectionFrame lead={<h1>{t('nav.albums')}</h1>} actions={newButton}>
      {!online && (
        <p className="hint-bar warn" role="status">
          <Icon name="wifioff" size={16} />
          {t('al.offline')}
        </p>
      )}
      {body}
      {menu && <Menu anchor={menu.anchor} items={menu.items} label={menu.label} onClose={() => setMenu(null)} />}
      {dialog?.kind === 'new' && (
        <AlbumNameDialog
          title="al.new"
          submitLabel="al.create"
          initial=""
          onClose={() => setDialog(null)}
          onSubmit={async (name) => {
            const album = await createAlbum(name)
            void navigate(albumPath(album.id))
          }}
        />
      )}
      {dialog?.kind === 'rename' && (
        <AlbumNameDialog
          title="al.rename_title"
          submitLabel="sm.save"
          initial={dialog.album.name}
          onClose={() => setDialog(null)}
          onSubmit={async (name) => {
            await updateAlbum(dialog.album.id, { name })
            reload()
          }}
        />
      )}
      {(dialog?.kind === 'new-smart' || dialog?.kind === 'edit-smart') && (
        <SmartAlbumDialog
          album={dialog.kind === 'edit-smart' ? dialog.album : undefined}
          onClose={() => setDialog(null)}
          onSaved={(album) => (dialog.kind === 'new-smart' ? void navigate(albumPath(album.id)) : reload())}
        />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog
          title={t('al.delete_title', { name: dialog.album.name })}
          text={t('al.delete_text')}
          confirmLabel={t('al.delete_btn')}
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            const { id, name } = dialog.album
            try {
              await deleteAlbum(id)
              toast({ text: t('al.deleted', { name }) })
              reload()
            } catch (cause) {
              toast({ text: t(errorKey(cause)) })
            }
          }}
        />
      )}
    </CollectionFrame>
  )
}
