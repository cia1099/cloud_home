import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { downloadArchive, downloadFile, ownFile, planDownload, type ArchiveFormat, type ArchiveWatch } from '../api/download'
import { hideFolderFromPhotos } from '../api/collections'
import { createFolder, renameFile, restoreFromTrash, trashFile, type FileItem } from '../api/files'
import { ApiError } from '../api/client'
import { errorKey } from '../api/errors'
import { Icon } from '../components/Icon'
import { modalOpen } from '../components/modal'
import type { Anchor } from '../components/floating'
import { Menu, type MenuCustom, type MenuItem } from '../components/Menu'
import { StateView } from '../components/StateView'
import { ColorRow, ColorSheet } from '../files/ColorPicker'
import { Collection, type CollectionActions, type SelectMode } from '../files/Collection'
import { DownloadDialog, MoveDialog } from '../files/Dialogs'
import { useSaveFiles } from '../files/useSaveFiles'
import { PLACEHOLDER_ID } from '../files/dnd'
import { SlideHint } from '../files/SlideHint'
import { useDragSession } from '../files/dragSession'
import { sharedColor } from '../files/folderColor'
import { affectsFolder, rangeIds, sortItems, toggleId, type Sort, type SortKey } from '../files/model'
import { useSort, useView } from '../files/prefs'
import { useThrottled } from '../files/useThrottled'
import { Breadcrumbs, SearchField, SelectionAction, SelectionBar, ViewToggle } from '../files/Toolbar'
import { useBreakpoint } from '../photos/useBreakpoint'
import { useCoarse } from '../files/useCoarse'
import { useCrumbs } from '../files/useCrumbs'
import { useFolderColor } from '../files/useFolderColor'
import { useFolderListing, useSearchListing, type Listing } from '../files/useListing'
import { useMoveItems } from '../files/useMoveItems'
import { INTL_TAGS } from '../i18n/locale'
import type { MessageKey } from '../i18n/messages/en'
import { useI18n } from '../i18n/useI18n'
import { ShareDialog } from '../shares/ShareDialog'
import { galleryOf, mediaKind, withPreview } from '../preview/model'
import { Preview } from '../preview/Preview'
import { useStreamEvent } from '../sse/useEventStream'
import { useToast } from '../toast/useToast'
import { useOnline } from '../shell/useOnline'
import { readDropped, takeDropped, droppedName } from '../upload/collect'
import { UploadButton } from '../upload/UploadButton'
import { useFileDrop } from '../upload/useFileDrop'
import { useUploadPickers } from '../upload/useUploadPickers'
import { usePageTitle } from '../shell/usePageTitle'
import { useUploads, useUploadStore } from '../upload/useUpload'

const SEARCH_DEBOUNCE_MS = 250
const NO_SELECTION: ReadonlySet<string> = new Set()
const SORT_LABELS: Record<SortKey, MessageKey> = { name: 'files.col.name', modified: 'files.col.modified', size: 'files.col.size' }

interface MenuState {
  anchor: Anchor
  items: (MenuItem | MenuCustom)[]
  label: string
}

type DialogName = 'move' | 'share' | 'download' | null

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

const errorCodeOf = (listing: Listing<unknown>) => (listing.status === 'error' && listing.error instanceof ApiError ? listing.error.code : '')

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
  // `?select=a,b` selects those items (Show in Folder from Photos, Undo of a move) and scrolls the first into view.
  const selectParam = params.get('select') ?? ''
  const selectId = selectParam.split(',')[0] || null
  const searching = query !== ''
  const coarse = useCoarse()
  const phone = useBreakpoint() === 'phone'
  const online = useOnline()
  const uploads = useUploadStore()
  const uploading = useUploads((s) => s.active)

  const [view, setView] = useView()
  const [sort, setSort] = useSort()
  const [draft, setDraft] = useState(query)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [dialog, setDialog] = useState<DialogName>(null)
  const [sharing, setSharing] = useState<FileItem | null>(null)
  const [coloring, setColoring] = useState<readonly FileItem[] | null>(null)
  const [renaming, setRenaming] = useState<{ id: string; error: string | null } | null>(null)
  // New Folder: a placeholder with an inline name field until the name is confirmed (`busy` while the request runs).
  const [creating, setCreating] = useState<{ name: string; busy: boolean } | null>(null)
  // The folder just created stays in the list until the next listing arrives, so there is no flash of an empty folder.
  const [made, setMade] = useState<{ base: readonly FileItem[]; item: FileItem } | null>(null)
  const [announce, setAnnounce] = useState('')
  const [marqueeing, setMarqueeing] = useState(false)
  const [focusId, setFocusId] = useState<string | null>(null)
  const [flashId, setFlashId] = useState<string | null>(null)

  const { listing: folderListing, reload: reloadFolder } = useFolderListing(folderId)
  const search = useSearchListing(searching ? query : null)
  const reloadSearch = search.reload
  const trail = useCrumbs(folderId)
  const listing = searching ? search.listing : folderListing
  const errorCode = errorCodeOf(listing)
  // A folder that is gone holds nothing: what is added here or while searching from here goes to the top folder (SI-23).
  const folderMissing = ['NOT_FOUND', 'BAD_REQUEST'].includes(errorCodeOf(folderListing))
  const folderGone = !searching && folderMissing
  usePageTitle(folderGone ? t('files.gone.title') : folderId ? (trail.at(-1)?.name ?? null) : t('files.title'))

  // Selection belongs to one folder or query; changing either empties it without an effect.
  const scope = `${folderId ?? ''}|${query}`
  const [selected, setSelected] = useState<{ scope: string; ids: ReadonlySet<string> }>({ scope, ids: NO_SELECTION })
  const selection = selected.scope === scope ? selected.ids : NO_SELECTION
  const anchor = useRef<string | null>(null)
  const updateSelection = useCallback((ids: ReadonlySet<string>) => setSelected({ scope, ids }), [scope])

  // Items that are on their way to another folder are out of the view already (per folder, so Undo and other folders are unaffected).
  const [hidden, setHidden] = useState<{ scope: string; ids: ReadonlySet<string> }>({ scope, ids: NO_SELECTION })
  const gone = hidden.scope === scope ? hidden.ids : NO_SELECTION
  const hide = useCallback(
    (ids: readonly string[], away: boolean) =>
      setHidden((prev) => {
        const next = new Set(prev.scope === scope ? prev.ids : [])
        for (const id of ids) {
          if (away) next.add(id)
          else next.delete(id)
        }
        return { scope, ids: next }
      }),
    [scope],
  )

  const items = useMemo(() => {
    if (listing.status !== 'ready') return []
    const fresh = !searching && made && made.base === listing.items && !listing.items.some((item) => item.id === made.item.id) ? [made.item] : []
    return sortItems([...listing.items, ...fresh].filter((item) => !gone.has(item.id)), sort, INTL_TAGS[locale])
  }, [listing, searching, made, gone, sort, locale])
  const selectedItems = useMemo(() => items.filter((item) => selection.has(item.id)), [items, selection])

  // "Show in Folder" from Photos arrives as ?select=<file id>: select that file (the list scrolls it into view).
  const listingReady = listing.status === 'ready'
  useEffect(() => {
    if (!selectId || !listingReady) return
    anchor.current = selectId
    updateSelection(new Set(selectParam.split(',')))
  }, [selectId, selectParam, listingReady, updateSelection])

  const refresh = useCallback(() => {
    reloadFolder()
    reloadSearch()
  }, [reloadFolder, reloadSearch])

  // Thousands of uploads report one change each: while they run, the open folder is loaded at most every 2 s.
  const reloadSoon = useThrottled(reloadFolder, uploading ? 2000 : 0)
  useStreamEvent('files', (event) => {
    if (affectsFolder(event, folderId)) reloadSoon()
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

  const reveal = useCallback(
    (ids: readonly string[], origin: string | null) => {
      if (origin === folderId) {
        anchor.current = ids[0]
        setFocusId(ids[0])
        updateSelection(new Set(ids))
      } else void navigate(`/files${origin ? `/${encodeURIComponent(origin)}` : ''}?select=${ids.map(encodeURIComponent).join(',')}`)
    },
    [folderId, navigate, updateSelection],
  )
  const moveItems = useMoveItems({ hide, refresh, reveal })

  const leaveMissing = useCallback(() => {
    if (!folderMissing) return
    setDraft('')
    void navigate('/files')
  }, [folderMissing, navigate])

  const canCreate = !searching && online
  const startCreate = useCallback(() => {
    if (!canCreate) return
    leaveMissing()
    setRenaming(null)
    updateSelection(NO_SELECTION)
    setFocusId(null)
    setCreating((prev) => prev ?? { name: t('files.untitled_folder'), busy: false })
  }, [canCreate, leaveMissing, updateSelection, t])

  const createHere = useCallback(
    async (typed: string) => {
      const name = typed.trim() || t('files.untitled_folder')
      setCreating({ name, busy: true })
      try {
        const created = await createFolder(name, folderId)
        setMade({ base: folderListing.status === 'ready' ? folderListing.items : [], item: created })
        setCreating(null)
        refresh()
        anchor.current = created.id
        updateSelection(new Set([created.id]))
        setFocusId(created.id)
        setFlashId(created.id)
        setAnnounce(t('files.created', { name: created.name }))
      } catch (cause) {
        // The placeholder returns with what was typed, so nothing is lost.
        setCreating({ name: typed, busy: false })
        fail(cause)
      }
    },
    [folderId, folderListing, refresh, updateSelection, fail, t],
  )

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

  const saver = useSaveFiles()
  /** Files download as they are (several as the device allows); a folder or a selection above the Settings limit asks for an archive format. */
  const startDownload = (targets: readonly FileItem[]) => {
    if (planDownload(targets) === 'archive') setDialog('download')
    else if (targets.length === 1) downloadFile(targets[0].id)
    else saver.start(targets.map((item) => ownFile(item.id, item.name, item.mime_type, item.size_bytes)), () => downloadSelection('zip'))
  }

  const downloadSelection = async (format: ArchiveFormat, watch?: ArchiveWatch) => {
    const name = selectedItems.length === 1 ? selectedItems[0].name : t('app.name')
    const { finished } = await downloadArchive(
      selectedItems.map((item) => item.id),
      format,
      name,
      watch,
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

  const destination =
    !folderMissing && trail.length > 0 ? { id: folderId, name: trail[trail.length - 1].name } : { id: folderMissing ? null : folderId, name: t('nav.files') }
  const pickers = useUploadPickers((picked) => {
    uploads.add(picked, destination)
    leaveMissing()
  })

  /** Right-click or long-press on blank space: what the folder itself can do. Clears the selection first, so the menu never describes it. */
  const openAreaMenu = (at: Anchor) => {
    updateSelection(NO_SELECTION)
    setMenu({
      anchor: at,
      label: t('files.title'),
      items: [
        { label: t('files.new_folder'), icon: 'folderPlus', disabled: !online, onSelect: startCreate },
        { label: t('upload.files'), icon: 'file', separated: true, disabled: !online, onSelect: pickers.pickFiles },
        { label: t('upload.folder'), icon: 'folder', disabled: !online, onSelect: pickers.pickFolder },
        { label: t('files.select_all'), icon: 'check', separated: true, disabled: items.length === 0, onSelect: () => updateSelection(new Set(items.map((item) => item.id))) },
      ],
    })
  }

  const actions: CollectionActions = {
    select,
    setSelection: updateSelection,
    clearSelection: () => updateSelection(NO_SELECTION),
    open,
    startRename: (item) => setRenaming({ id: item.id, error: null }),
    commitRename: (item, name) => void (item.id === PLACEHOLDER_ID ? createHere(name) : commitRename(item, name)),
    cancelRename: () => (creating ? setCreating(null) : setRenaming(null)),
    areaMenu: searching || listing.status !== 'ready' ? undefined : openAreaMenu,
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

  // N starts a new folder, Cmd/Ctrl+A selects every item, Esc lets go of the selection, when no menu, dialog or layer is
  // open. None of them fires while typing.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]') !== null
      if (typing || menu || dialog || previewId || modalOpen()) return
      if (event.key === 'Escape' && selection.size > 0) updateSelection(NO_SELECTION)
      else if (event.key.toLowerCase() === 'a' && (event.metaKey || event.ctrlKey) && !event.altKey) {
        event.preventDefault() // otherwise the browser marks the text of the whole window
        updateSelection(new Set(items.map((item) => item.id)))
      }
      else if (event.key.toLowerCase() === 'n' && !event.metaKey && !event.ctrlKey && !event.altKey && !event.repeat && canCreate) {
        event.preventDefault()
        startCreate()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [menu, dialog, previewId, items, selection, canCreate, startCreate, updateSelection])

  const previewItem = previewId ? items.find((item) => item.id === previewId) : undefined
  const previewKind = previewItem ? mediaKind(previewItem) : null
  const closePreview = () => {
    if ((location.state as { preview?: boolean } | null)?.preview) void navigate(-1)
    else setParams((prev) => withPreview(prev, null), { replace: true })
  }

  const { dragging, handlers: dropHandlers } = useFileDrop(online, (items) => {
    const dropped = takeDropped(items)
    uploads.read(droppedName(dropped), (signal, onFound) => readDropped(dropped, signal, onFound), (collected) => uploads.add(collected, destination)).catch(fail)
    leaveMissing()
  })

  const onSort = (key: SortKey) => setSort(sort.key === key ? { key, dir: sort.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' })

  const openSortMenu = (target: HTMLElement) => {
    const pick = (next: Sort) => () => setSort(next)
    setMenu({
      anchor: target,
      label: t('files.sort_by'),
      items: [
        ...(['name', 'modified', 'size'] as const).map((key) => ({ label: t(SORT_LABELS[key]), checked: sort.key === key, onSelect: pick({ ...sort, key }) })),
        { label: t('files.sort.asc'), checked: sort.dir === 'asc', separated: true, onSelect: pick({ ...sort, dir: 'asc' }) },
        { label: t('files.sort.desc'), checked: sort.dir === 'desc', onSelect: pick({ ...sort, dir: 'desc' }) },
      ],
    })
  }

  const placeholder = useMemo<FileItem>(
    () => ({ id: PLACEHOLDER_ID, name: creating?.name ?? '', file_type: 'folder', size_bytes: 0, mime_type: null, parent_id: folderId, color: null, created_at: '', updated_at: '' }),
    [creating?.name, folderId],
  )

  // While items are being dragged the breadcrumb stays in the bar: it is a drop target the selection bar would hide.
  const itemsDragged = useDragSession() !== null
  const selecting = selectedItems.length > 0 && !itemsDragged
  // A folder that is gone has no crumb: its name will not arrive, and the one it had is no longer true.
  const barTrail = folderGone ? [] : folderId && trail.length === 0 ? [{ id: folderId, name: '…' }] : trail

  /** What stands where the items would be. */
  let instead: ReactNode
  if (listing.status === 'loading') {
    instead = <Skeleton list={view === 'list'} />
  } else if (listing.status === 'error') {
    const retry = (
      <button type="button" className="btn primary" onClick={refresh}>
        {t('retry')}
      </button>
    )
    if (errorCode === 'DRIVE_UNAVAILABLE') instead = <StateView icon="drive" tone="warn" title={t('files.error_drive.title')} text={t('files.error_drive.text')}>{retry}</StateView>
    else if (errorCode === 'NETWORK') instead = <StateView icon="wifioff" tone="gray" title={t('files.offline.title')} text={t('files.offline.text')}>{retry}</StateView>
    else if (folderGone) {
      instead = (
        <StateView icon="folder" tone="gray" title={t('files.gone.title')} text={t(errorKey(listing.error))}>
          <button type="button" className="btn primary" onClick={() => void navigate('/files')}>
            {t('files.gone.action')}
          </button>
        </StateView>
      )
    } else instead = <StateView icon="alert" tone="err" title={t('files.error.title')} text={t('files.error.text')}>{retry}</StateView>
  } else if (items.length === 0 && !creating) {
    instead = searching ? (
      <StateView icon="search" tone="gray" title={t('files.search.empty.title')} text={t('files.search.empty.text', { q: query })} />
    ) : (
      <StateView icon="folder" title={t('files.empty.title')} text={t('files.empty.text')}>
        <div className="state-acts">
          <button type="button" className="btn primary" disabled={!online} onClick={pickers.pickFiles}>
            <Icon name="upload" size={18} />
            {t('upload.files')}
          </button>
          <button type="button" className="btn tint" disabled={!online} onClick={startCreate}>
            <Icon name="folderPlus" size={18} />
            {t('files.new_folder')}
          </button>
        </div>
      </StateView>
    )
  }

  const resultsHead = searching && listing.status === 'ready' && items.length > 0 && (
    <div className="results-head">
      <h2 className="h2">{t('files.search.results_for', { q: query })}</h2>
      <span className="small" role="status">
        {tn('files.found', search.total)}
      </span>
    </div>
  )
  const searchField = <SearchField value={draft} onChange={setDraft} />

  return (
    <div className="fpage" {...dropHandlers}>
      <h1 className="sr-only">{t('files.title')}</h1>
      {pickers.inputs}
      <div className="sr-only" role="status">
        {announce}
      </div>
      <div className={selecting ? 'bar sel' : 'bar'}>
        {selecting ? (
          <SelectionBar
            count={selectedItems.length}
            group={!searching && items.length > 1 && selectedItems.length === items.length ? (trail.length > 0 ? trail[trail.length - 1].name : t('files.title')) : undefined}
            quiet={marqueeing}
            onClear={() => updateSelection(NO_SELECTION)}
          >
            <SelectionAction icon="download" label={t('download.action')} onClick={() => startDownload(selectedItems)} />
            {selectedItems.length === 1 && <SelectionAction icon="share" label={t('share.action')} onClick={() => setDialog('share')} />}
            {selectedItems.length === 1 && <SelectionAction icon="edit" label={t('files.rename')} onClick={() => setRenaming({ id: selectedItems[0].id, error: null })} />}
            <SelectionAction icon="move" label={t('files.move')} onClick={() => setDialog('move')} />
            <SelectionAction icon="trash" label={t('files.delete')} danger onClick={() => void trash(selectedItems)} />
          </SelectionBar>
        ) : (
          <>
            <Breadcrumbs trail={barTrail} onNavigate={() => setDraft('')} />
            {!phone && searchField}
            {!phone && <ViewToggle view={view} onChange={setView} />}
            <button type="button" className="ibtn" aria-label={t('files.sort_by')} aria-haspopup="menu" onClick={(event) => openSortMenu(event.currentTarget)}>
              <Icon name="sort" size={20} />
            </button>
            {!searching && (
              <button type="button" className="btn tint btn-new" title={t('files.new_folder')} disabled={!online} onClick={startCreate}>
                <Icon name="folderPlus" size={16} />
                <span className="btn-new-label">{t('files.new_folder')}</span>
              </button>
            )}
            <UploadButton disabled={!online} pickFiles={pickers.pickFiles} pickFolder={pickers.pickFolder} onNewFolder={canCreate ? startCreate : undefined} />
          </>
        )}
        <SlideHint selecting={selecting} items covered={menu !== null} />
      </div>

      {!phone && resultsHead}

      <Collection
        key={folderId ?? 'root'}
        items={instead ? [] : creating ? [placeholder, ...items] : items}
        view={view}
        sort={sort}
        onSort={onSort}
        selection={selection}
        renamingId={creating ? (creating.busy ? null : PLACEHOLDER_ID) : (renaming?.id ?? null)}
        renameError={renaming?.error ?? null}
        coarse={coarse}
        label={t('files.items')}
        revealId={creating ? PLACEHOLDER_ID : (focusId ?? selectId)}
        flashId={flashId}
        movable={online && !searching && !coarse} // touch keeps Move (a long press must open the menu, not start a drag)
        actions={actions}
        onMarquee={setMarqueeing}
        header={
          phone ? (
            <>
              <div className="search-row">
                {searchField}
                <ViewToggle view={view} onChange={setView} />
              </div>
              {resultsHead}
            </>
          ) : undefined
        }
        instead={instead}
        footer={
          !instead && searching && search.hasMore ? (
            <div className="more-row">
              <button type="button" className="btn plain" disabled={search.loadingMore} onClick={search.loadMore}>
                {t('files.search.more')}
              </button>
            </div>
          ) : undefined
        }
      />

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
      {dialog === 'share' && selectedItems.length === 1 && <ShareDialog item={selectedItems[0]} onClose={() => setDialog(null)} />}
      {dialog === 'download' && selectedItems.length > 0 && (
        <DownloadDialog count={selectedItems.length} onDownload={downloadSelection} onClose={() => setDialog(null)} />
      )}
      {saver.panel}
      {dialog === 'move' && (
        <MoveDialog
          moving={selectedItems}
          onClose={() => setDialog(null)}
          onMove={(target) => void moveItems(selectedItems, target, folderId)}
        />
      )}
    </div>
  )
}
