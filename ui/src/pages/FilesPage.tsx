import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { downloadArchive, downloadFile, type ArchiveFormat } from '../api/download'
import { hideFolderFromPhotos } from '../api/collections'
import { createFolder, moveFile, renameFile, restoreFromTrash, trashFile, type FileItem } from '../api/files'
import { ApiError } from '../api/client'
import { errorKey } from '../api/errors'
import { Icon } from '../components/Icon'
import { Menu, type MenuAnchor, type MenuCustom, type MenuItem } from '../components/Menu'
import { StateView } from '../components/StateView'
import { ColorRow, ColorSheet } from '../files/ColorPicker'
import { Collection, type CollectionActions, type SelectMode } from '../files/Collection'
import { DownloadDialog, MoveDialog, NewFolderDialog } from '../files/Dialogs'
import { sharedColor } from '../files/folderColor'
import { affectsFolder, rangeIds, sortItems, toggleId, type Sort, type SortKey } from '../files/model'
import { useSort, useView } from '../files/prefs'
import { Breadcrumbs, SearchField, SelectionBar, ViewToggle } from '../files/Toolbar'
import { useCoarse } from '../files/useCoarse'
import { useCrumbs } from '../files/useCrumbs'
import { useFolderColor } from '../files/useFolderColor'
import { useFolderListing, useSearchListing } from '../files/useListing'
import { INTL_TAGS } from '../i18n/locale'
import type { MessageKey } from '../i18n/messages/en'
import { useI18n } from '../i18n/useI18n'
import { ShareDialog } from '../shares/ShareDialog'
import { galleryOf, mediaKind } from '../preview/model'
import { Preview } from '../preview/Preview'
import { useStreamEvent } from '../sse/useEventStream'
import { useToast } from '../toast/useToast'
import { useOnline } from '../shell/useOnline'
import { fromDrop } from '../upload/collect'
import { UploadButton } from '../upload/UploadButton'
import { useFileDrop } from '../upload/useFileDrop'
import { useUpload } from '../upload/useUpload'

const SEARCH_DEBOUNCE_MS = 250
const NO_SELECTION: ReadonlySet<string> = new Set()
const SORT_LABELS: Record<SortKey, MessageKey> = { name: 'files.col.name', modified: 'files.col.modified', size: 'files.col.size' }

interface MenuState {
  anchor: MenuAnchor
  items: (MenuItem | MenuCustom)[]
  label: string
}

function withPreview(prev: URLSearchParams, id: string | null) {
  const next = new URLSearchParams(prev)
  if (id) next.set('preview', id)
  else next.delete('preview')
  return next
}

type DialogName = 'new-folder' | 'move' | 'share' | 'download' | null

function Skeleton({ list }: { list: boolean }) {
  const { t } = useI18n()
  return (
    <div className={list ? 'skeleton skeleton-list' : 'skeleton skeleton-grid'} aria-busy="true" aria-label={t('loading')} role="status">
      {Array.from({ length: list ? 10 : 12 }, (_, i) => (
        <div key={i} className="sk" />
      ))}
    </div>
  )
}

/** The Files screen: browse a folder (or search results), select, rename, move, trash, create folders. */
export function FilesPage() {
  const { t, tn, locale } = useI18n()
  const toast = useToast()
  const navigate = useNavigate()
  const folderId = useParams().folderId ?? null
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const previewId = params.get('preview')
  const query = params.get('q')?.trim() ?? ''
  const selectId = params.get('select')
  const searching = query !== ''
  const coarse = useCoarse()
  const online = useOnline()
  const { enqueue } = useUpload()

  const [view, setView] = useView()
  const [sort, setSort] = useSort()
  const [draft, setDraft] = useState(query)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [dialog, setDialog] = useState<DialogName>(null)
  const [sharing, setSharing] = useState<FileItem | null>(null)
  const [coloring, setColoring] = useState<readonly FileItem[] | null>(null)
  const [renaming, setRenaming] = useState<{ id: string; error: string | null } | null>(null)

  const { listing: folderListing, reload: reloadFolder } = useFolderListing(folderId)
  const search = useSearchListing(searching ? query : null)
  const reloadSearch = search.reload
  const trail = useCrumbs(folderId)
  const listing = searching ? search.listing : folderListing

  // Selection belongs to one folder or query; changing either empties it without an effect.
  const scope = `${folderId ?? ''}|${query}`
  const [selected, setSelected] = useState<{ scope: string; ids: ReadonlySet<string> }>({ scope, ids: NO_SELECTION })
  const selection = selected.scope === scope ? selected.ids : NO_SELECTION
  const anchor = useRef<string | null>(null)
  const updateSelection = useCallback((ids: ReadonlySet<string>) => setSelected({ scope, ids }), [scope])

  const items = useMemo(() => (listing.status === 'ready' ? sortItems(listing.items, sort, INTL_TAGS[locale]) : []), [listing, sort, locale])
  const selectedItems = useMemo(() => items.filter((item) => selection.has(item.id)), [items, selection])

  // "Show in Folder" from Photos arrives as ?select=<file id>: select that file (the list scrolls it into view).
  const listingReady = listing.status === 'ready'
  useEffect(() => {
    if (!selectId || !listingReady) return
    anchor.current = selectId
    updateSelection(new Set([selectId]))
  }, [selectId, listingReady, updateSelection])

  const refresh = useCallback(() => {
    reloadFolder()
    reloadSearch()
  }, [reloadFolder, reloadSearch])

  useStreamEvent('files', (event) => {
    if (affectsFolder(event, folderId)) reloadFolder()
    if (searching) reloadSearch()
  })

  // The URL holds the committed query; the field holds what is typed until the debounce fires.
  useEffect(() => {
    const next = draft.trim()
    if (next === query) return
    const timer = window.setTimeout(() => {
      setParams(
        (prev) => {
          const copy = new URLSearchParams(prev)
          if (next) copy.set('q', next)
          else copy.delete('q')
          return copy
        },
        { replace: true },
      )
    }, next ? SEARCH_DEBOUNCE_MS : 0)
    return () => window.clearTimeout(timer)
  }, [draft, query, setParams])

  const closeMenu = useCallback(() => setMenu(null), [])

  const open = useCallback(
    (item: FileItem) => {
      if (item.file_type === 'folder') {
        setDraft('')
        void navigate(`/files/${encodeURIComponent(item.id)}`)
      } else if (mediaKind(item)) {
        // The preview lives in the URL so Back closes it and the folder underneath keeps its scroll and selection.
        setParams((prev) => withPreview(prev, item.id), { state: { preview: true } })
      } else {
        downloadFile(item.id)
        toast({ text: t('preview.downloading', { name: item.name }) })
      }
    },
    [navigate, setParams, toast, t],
  )

  const select = useCallback(
    (item: FileItem, mode: SelectMode) => {
      if (mode === 'range') {
        updateSelection(new Set(rangeIds(items.map((i) => i.id), anchor.current ?? item.id, item.id)))
        return
      }
      anchor.current = item.id
      updateSelection(mode === 'toggle' ? toggleId(selection, item.id) : new Set([item.id]))
    },
    [items, selection, updateSelection],
  )

  const fail = useCallback((cause: unknown) => toast({ text: t(errorKey(cause)) }), [toast, t])

  const trash = useCallback(
    async (targets: readonly FileItem[]) => {
      const results = await Promise.allSettled(targets.map((item) => trashFile(item.id)))
      const done = targets.filter((_, i) => results[i].status === 'fulfilled')
      const failed = results.find((r) => r.status === 'rejected')
      updateSelection(NO_SELECTION)
      refresh()
      if (failed) fail(failed.reason)
      if (done.length === 0) return
      toast({
        text: tn('files.trashed', done.length),
        action: {
          label: t('files.undo'),
          run: () => {
            Promise.all(done.map((item) => restoreFromTrash(item.id)))
              .catch(fail)
              .finally(refresh)
          },
        },
      })
    },
    [refresh, fail, toast, tn, t, updateSelection],
  )

  const commitRename = useCallback(
    async (item: FileItem, name: string) => {
      const next = name.trim()
      if (!next || next === item.name) {
        setRenaming(null)
        return
      }
      try {
        await renameFile(item.id, next)
        setRenaming(null)
        refresh()
      } catch (cause) {
        setRenaming({ id: item.id, error: t(errorKey(cause)) })
      }
    },
    [refresh, t],
  )

  /** One plain file downloads directly; folders and multiple items ask for an archive format. */
  const startDownload = (targets: readonly FileItem[]) => {
    if (targets.length === 1 && targets[0].file_type === 'file') downloadFile(targets[0].id)
    else setDialog('download')
  }

  const downloadSelection = async (format: ArchiveFormat) => {
    const name = selectedItems.length === 1 ? selectedItems[0].name : t('app.name')
    const { finished } = await downloadArchive(
      selectedItems.map((item) => item.id),
      format,
      name,
    )
    void finished.then(() => toast({ text: t('download.done') }), fail)
  }

  const toggleHiddenFromPhotos = (folder: FileItem) => {
    const hidden = !folder.hide_from_photos
    hideFolderFromPhotos(folder.id, hidden).then(() => {
      toast({ text: t(hidden ? 'fh.toast_on' : 'fh.toast_off', { name: folder.name }) })
      refresh()
    }, () => toast({ text: t('fh.fail') }))
  }

  const colorFolders = useFolderColor(refresh)

  const targetsFor = (item: FileItem) => (selection.has(item.id) ? selectedItems : [item])

  const actions: CollectionActions = {
    select,
    selectAll: () => updateSelection(new Set(items.map((item) => item.id))),
    clearSelection: () => updateSelection(NO_SELECTION),
    open,
    startRename: (item) => setRenaming({ id: item.id, error: null }),
    commitRename: (item, name) => void commitRename(item, name),
    cancelRename: () => setRenaming(null),
    trashSelection: () => void trash(selectedItems),
    menu: (item, at) => {
      const targets = targetsFor(item)
      const single = targets.length === 1
      const entries: (MenuItem | MenuCustom)[] = []
      if (single && item.file_type === 'folder') entries.push({ label: t('files.open'), icon: 'folder', onSelect: () => open(item) })
      entries.push({ label: t('download.action'), icon: 'download', onSelect: () => startDownload(targets) })
      if (single) entries.push({ label: t('files.rename'), icon: 'edit', onSelect: () => setRenaming({ id: item.id, error: null }) })
      if (single) entries.push({ label: t('share.action'), icon: 'share', onSelect: () => setDialog('share') })
      entries.push({ label: t('files.move'), icon: 'move', onSelect: () => setDialog('move') })
      if (single && item.file_type === 'folder') entries.push({ label: t(item.hide_from_photos ? 'fh.menu_show' : 'fh.title'), icon: item.hide_from_photos ? 'eye' : 'eyeOff', disabled: !online, onSelect: () => toggleHiddenFromPhotos(item) })
      if (targets.every((target) => target.file_type === 'folder')) {
        const initial = sharedColor(targets)
        if (coarse) entries.push({ label: t('fc.title'), icon: 'folder', separated: true, onSelect: () => setColoring(targets) })
        else {
          const row = <ColorRow initial={initial} disabled={!online} apply={(color, previous) => colorFolders(targets, color, previous)} />
          entries.push({ label: t('fc.title'), custom: row, separated: true })
        }
      }
      entries.push({ label: t('files.delete'), icon: 'trash', danger: true, separated: true, onSelect: () => void trash(targets) })
      setMenu({ anchor: at, items: entries, label: t('files.actions', { name: item.name }) })
    },
  }

  const previewItem = previewId ? items.find((item) => item.id === previewId) : undefined
  const previewKind = previewItem ? mediaKind(previewItem) : null
  const closePreview = () => {
    if ((location.state as { preview?: boolean } | null)?.preview) void navigate(-1)
    else setParams((prev) => withPreview(prev, null), { replace: true })
  }

  const destination = { id: folderId, name: trail.length > 0 ? trail[trail.length - 1].name : t('nav.files') }
  const { dragging, handlers: dropHandlers } = useFileDrop(online, (items) => {
    fromDrop(items).then((picked) => enqueue(picked, destination), fail)
  })

  const onSort = (key: SortKey) => setSort(sort.key === key ? { key, dir: sort.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' })

  const openSortMenu = (target: HTMLElement) => {
    const box = target.getBoundingClientRect()
    const pick = (next: Sort) => () => setSort(next)
    setMenu({
      anchor: { x: box.right - 220, y: box.bottom + 6 },
      label: t('files.sort_by'),
      items: [
        ...(['name', 'modified', 'size'] as const).map((key) => ({ label: t(SORT_LABELS[key]), checked: sort.key === key, onSelect: pick({ ...sort, key }) })),
        { label: t('files.sort.asc'), checked: sort.dir === 'asc', separated: true, onSelect: pick({ ...sort, dir: 'asc' }) },
        { label: t('files.sort.desc'), checked: sort.dir === 'desc', onSelect: pick({ ...sort, dir: 'desc' }) },
      ],
    })
  }

  const selecting = selectedItems.length > 0
  const barTrail = folderId && trail.length === 0 ? [{ id: folderId, name: '…' }] : trail

  let body: ReactNode
  if (listing.status === 'loading') {
    body = <Skeleton list={view === 'list'} />
  } else if (listing.status === 'error') {
    const code = listing.error instanceof ApiError ? listing.error.code : ''
    const retry = (
      <button type="button" className="btn primary" onClick={refresh}>
        {t('retry')}
      </button>
    )
    if (code === 'DRIVE_UNAVAILABLE') body = <StateView icon="drive" tone="warn" title={t('files.error_drive.title')} text={t('files.error_drive.text')}>{retry}</StateView>
    else if (code === 'NETWORK') body = <StateView icon="wifioff" tone="gray" title={t('files.offline.title')} text={t('files.offline.text')}>{retry}</StateView>
    else if (!searching && (code === 'NOT_FOUND' || code === 'BAD_REQUEST')) {
      body = (
        <StateView icon="folder" tone="gray" title={t('files.gone.title')} text={t(errorKey(listing.error))}>
          <button type="button" className="btn primary" onClick={() => void navigate('/files')}>
            {t('files.gone.action')}
          </button>
        </StateView>
      )
    } else body = <StateView icon="alert" tone="err" title={t('files.error.title')} text={t('files.error.text')}>{retry}</StateView>
  } else if (items.length === 0) {
    body = searching ? (
      <StateView icon="search" tone="gray" title={t('files.search.empty.title')} text={t('files.search.empty.text', { q: query })} />
    ) : (
      <StateView icon="folder" title={t('files.empty.title')} text={t('files.empty.text')}>
        <button type="button" className="btn primary" onClick={() => setDialog('new-folder')}>
          <Icon name="folderPlus" size={18} />
          {t('files.new_folder')}
        </button>
      </StateView>
    )
  } else {
    body = (
      <Collection
        items={items}
        view={view}
        sort={sort}
        onSort={onSort}
        selection={selection}
        renamingId={renaming?.id ?? null}
        renameError={renaming?.error ?? null}
        coarse={coarse}
        label={t('files.items')}
        revealId={selectId}
        actions={actions}
        footer={
          searching && search.hasMore ? (
            <div className="more-row">
              <button type="button" className="btn plain" disabled={search.loadingMore} onClick={search.loadMore}>
                {t('files.search.more')}
              </button>
            </div>
          ) : undefined
        }
      />
    )
  }

  return (
    <div className="fpage" {...dropHandlers}>
      <h1 className="sr-only">{t('files.title')}</h1>
      <div className={selecting ? 'bar sel' : 'bar'}>
        {selecting ? (
          <SelectionBar
            count={selectedItems.length}
            single={selectedItems.length === 1}
            onDownload={() => startDownload(selectedItems)}
            onShare={() => setDialog('share')}
            onRename={() => setRenaming({ id: selectedItems[0].id, error: null })}
            onMove={() => setDialog('move')}
            onTrash={() => void trash(selectedItems)}
            onClear={() => updateSelection(NO_SELECTION)}
          />
        ) : (
          <>
            <Breadcrumbs trail={barTrail} onNavigate={() => setDraft('')} />
            <SearchField value={draft} onChange={setDraft} />
            <ViewToggle view={view} onChange={setView} />
            <button type="button" className="ibtn" aria-label={t('files.sort_by')} aria-haspopup="menu" onClick={(event) => openSortMenu(event.currentTarget)}>
              <Icon name="sort" size={20} />
            </button>
            <UploadButton disabled={!online} onPick={(picked) => enqueue(picked, destination)} onNewFolder={() => setDialog('new-folder')} />
          </>
        )}
      </div>

      {searching && listing.status === 'ready' && items.length > 0 && (
        <div className="results-head">
          <h2 className="h2">{t('files.search.results_for', { q: query })}</h2>
          <span className="small" role="status">
            {tn('files.found', search.total)}
          </span>
        </div>
      )}

      {body}

      {dragging && (
        <div className="drop" aria-hidden="true">
          <div className="in">
            <span className="dz">
              <Icon name="upload" size={40} />
            </span>
            <h2>{t('upload.drop.title')}</h2>
            <p>{t('upload.drop.text', { folder: destination.name })}</p>
          </div>
        </div>
      )}

      {previewItem && previewKind && (
        <Preview
          item={previewItem}
          kind={previewKind}
          gallery={galleryOf(items, previewItem)}
          onGo={(id) => setParams((prev) => withPreview(prev, id), { replace: true, state: { preview: true } })}
          onClose={closePreview}
          onShare={() => setSharing(previewItem)}
          onSaved={refresh}
        />
      )}
      {sharing && <ShareDialog item={sharing} onClose={() => setSharing(null)} />}
      {coloring && (
        <ColorSheet
          name={coloring.length === 1 ? coloring[0].name : null}
          initial={sharedColor(coloring)}
          disabled={!online}
          apply={(color, previous) => colorFolders(coloring, color, previous)}
          onClose={() => setColoring(null)}
        />
      )}
      {menu && <Menu anchor={menu.anchor} items={menu.items} label={menu.label} onClose={closeMenu} />}
      {dialog === 'new-folder' && (
        <NewFolderDialog
          onClose={() => setDialog(null)}
          onCreate={async (name) => {
            const created = await createFolder(name, folderId)
            refresh()
            anchor.current = created.id
            updateSelection(new Set([created.id]))
          }}
        />
      )}
      {dialog === 'share' && selectedItems.length === 1 && <ShareDialog item={selectedItems[0]} onClose={() => setDialog(null)} />}
      {dialog === 'download' && selectedItems.length > 0 && (
        <DownloadDialog count={selectedItems.length} onDownload={downloadSelection} onClose={() => setDialog(null)} />
      )}
      {dialog === 'move' && (
        <MoveDialog
          moving={selectedItems}
          onClose={() => setDialog(null)}
          onMove={async (target) => {
            try {
              for (const item of selectedItems) await moveFile(item.id, target)
            } finally {
              refresh()
            }
            updateSelection(NO_SELECTION)
          }}
        />
      )}
    </div>
  )
}
