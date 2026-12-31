import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { downloadArchive, downloadFile, ownFile, planDownload, type ArchiveFormat, type ArchiveWatch } from '../api/download'
import { errorKey } from '../api/errors'
import { setAlbumCover, type Album } from '../api/collections'
import type { Photo } from '../api/photos'
import { AddToAlbumDialog } from '../collections/AddToAlbumDialog'
import { Icon, type IconName } from '../components/Icon'
import type { Anchor } from '../components/floating'
import { modalOpen } from '../components/modal'
import { Menu, type MenuItem } from '../components/Menu'
import { LoadError, StateView } from '../components/StateView'
import { DownloadDialog } from '../files/Dialogs'
import { useSaveFiles } from '../files/useSaveFiles'
import { usePreference } from '../files/prefs'
import { SlideHint } from '../files/SlideHint'
import { INTL_TAGS } from '../i18n/locale'
import { useI18n } from '../i18n/useI18n'
import { ShareDialog } from '../shares/ShareDialog'
import { useStreamEvent } from '../sse/useEventStream'
import { useOnline } from '../shell/useOnline'
import { useToast } from '../toast/useToast'
import { fromInput, readDropped, takeDropped, type Picked } from '../upload/collect'
import { useFileDrop } from '../upload/useFileDrop'
import { useUploadStore } from '../upload/useUpload'
import { photoChange } from './events'
import { Gallery, type GalleryHandle, type PickMode } from './Gallery'
import { keyBelongsToSplit } from '../maps/sheetHold'
import { Lightbox, type Side } from './Lightbox'
import { PADDING, ZOOM_SPECS, ZOOMS, type Zoom } from './layout'
import { extendTo, toggleGroup } from './selection'
import { bucketSlots, listSlots } from './stripSlots'
import { loadedPhotos, neighborOf, visibleRangeText, type Neighbor } from './timeline'
import { onlyImages, photosDestinations, PHOTOS_FOLDER } from './upload'
import { useBreakpoint, useNarrowerThan } from './useBreakpoint'
import { hideLeaves, usePhotoActions, type Scope } from './usePhotoActions'
import type { PhotoStream } from './usePhotoStream'

const TOP_THRESHOLD = 40
const RELOAD_DELAY_MS = 300
const FRESH_MS = 1200
const REMOVED_NOTE_MS = 3000
const NO_SELECTION: ReadonlySet<string> = new Set()

const sideOf = (n: Neighbor): Side => (n === null ? null : 'photo' in n ? n.photo : 'pending')

function ZoomControl({ zoom, onChange }: { zoom: Zoom; onChange: (zoom: Zoom) => void }) {
  const { t } = useI18n()
  return (
    <div className="seg" role="radiogroup" aria-label={t('zoom.label')}>
      {ZOOMS.map((value) => (
        <button key={value} type="button" role="radio" aria-checked={zoom === value} onClick={() => onChange(value)}>
          {t(`zoom.${value}`)}
        </button>
      ))}
    </div>
  )
}

/** Placeholder with the footprint of the real wall at this zoom: group headers and rows of blocks with varied shapes. */
function WallSkeleton({ zoom, label }: { zoom: Zoom; label: string }) {
  const bp = useBreakpoint()
  const spec = ZOOM_SPECS[zoom][bp]
  const pad = PADDING[bp]
  const shapes = [[1.5, 0.75, 1.33, 1], [1, 1.78, 0.8], [1.33, 1.5, 1, 0.75, 1.5], [0.75, 1.5, 1.2]]
  return (
    <div className="pskel" role="status" aria-busy="true" aria-label={label} style={{ paddingInlineStart: pad.start, paddingInlineEnd: pad.end }}>
      {shapes.map((row, g) => (
        <div key={g} className="pskel-group">
          <div className="sk-h" style={{ width: g % 2 ? 180 : 120, height: 18, margin: `${(spec.header - 18) / 2}px 0` }} />
          <div className="pskel-row" style={{ height: spec.target, gap: spec.gap }}>
            {row.map((aspect, i) => (
              <div key={i} className="sk-ph" style={{ position: 'relative', width: aspect * spec.target, height: spec.target, borderRadius: spec.radius }} />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

/** The photo `delta` steps from `photo` inside the photos of the map's grid (newest first); one that is not loaded yet is asked for by its day. */
const scopedNeighbor = (scope: readonly { id: string; day: string }[], loaded: ReadonlyMap<string, Photo>, photo: Photo, delta: 1 | -1): Neighbor => {
  const at = scope.findIndex((entry) => entry.id === photo.id)
  const next = scope[at + delta]
  if (at < 0 || !next) return null
  const found = loaded.get(next.id)
  return found ? { photo: found } : { pending: next.day }
}

/** The photo `delta` steps from `photo` in a flat list (an album's own order). */
const flatNeighbor = (list: readonly Photo[], photo: Photo, delta: 1 | -1): Neighbor => {
  const next = list[list.findIndex((p) => p.id === photo.id) + delta]
  return next ? { photo: next } : null
}

export interface WallProps {
  stream: PhotoStream
  scope: Scope
  /** The album this wall shows; a manual one is laid out in its own order without date headers, a smart one by date. */
  album?: Album
  /** Toolbar content before the buttons (a title, or a back button). */
  lead: ReactNode
  /** Extra toolbar buttons (Add Photos, Arrange, the more menu). */
  extra?: ReactNode
  /** A heading block above the wall. */
  header?: ReactNode
  /** Shown instead of the wall when there are no photos. */
  empty: { icon: IconName; title: string; text: string }
  /** Offers Upload Photos and accepts dropped files (the main library only). */
  upload?: boolean
  /** The wall changed membership or marks: pages that show counts fetch them again. */
  onChanged?: () => void
  /** The Map view: replaces the wall under the same toolbar, lightbox and actions. */
  map?: (api: MapApi) => ReactNode
  /** The lightbox's "Open in Map": the page switches to the Map view at this photo. */
  onOpenMap?: (photo: Photo) => void
}

/** What the Map view asks of the wall around it. */
export interface MapApi {
  /** Opens the lightbox on a photo of the map's grid; previous and next stay inside `scope` (the grid's order, newest first). */
  open: (id: string, scope: readonly { id: string; day: string }[]) => void
}

/**
 * A wall of photos with selection, the lightbox, and the actions on them (R-077, R-078). Pages choose the
 * stream (library, a filter, an album) and what surrounds the wall; the open photo lives in `?p=`.
 */
export function Wall({ stream, scope, album, lead, extra, header, empty, upload = false, onChanged, map, onOpenMap }: WallProps) {
  const { t, tn, locale } = useI18n()
  const toast = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const openId = params.get('p')
  const dayHint = params.get('d')
  const online = useOnline()
  const uploads = useUploadStore()
  const flat = album?.kind === 'album'
  const byPlace = stream.sections !== null
  // Six actions, the count and Done fit in one row with the full words only from here (R-125).
  const shortLabels = useNarrowerThan(1360)
  const { days, byDay, photoById, reload, bucketOf } = stream
  const [zoomPref, setZoom] = usePreference<Zoom>('ch.photos.zoom', 'days', (raw) => ZOOMS.find((z) => z === raw) ?? undefined)
  const zoom = flat || byPlace ? 'days' : zoomPref
  const [mapScope, setClusterScope] = useState<readonly { id: string; day: string }[] | null>(null)
  const mapShown = map !== undefined
  // A photo that was removed (its day is loaded without it) leaves the map's list; Undo brings it back in its place.
  const scopedOnly = useMemo(() => (mapShown && mapScope ? mapScope.filter((entry) => !byDay.has(entry.day) || photoById.has(entry.id)) : null), [mapShown, mapScope, byDay, photoById])
  const gallery = useRef<GalleryHandle>(null)
  const picker = useRef<HTMLInputElement>(null)

  const [selected, setSelected] = useState<ReadonlySet<string>>(NO_SELECTION)
  const [manual, setManual] = useState(false)
  const [selectionGroup, setSelectionGroup] = useState<string | null>(null)
  const anchor = useRef<string | null>(null)
  // A photo that left the view (trashed, hidden, removed) leaves the selection too.
  if ([...selected].some((id) => !photoById.has(id))) setSelected(new Set([...selected].filter((id) => photoById.has(id))))
  const selecting = manual || selected.size > 0
  const [selectDrag, setSelectDrag] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [sharing, setSharing] = useState<Photo | null>(null)
  const [albumTargets, setAlbumTargets] = useState<readonly string[] | null>(null)
  /** The menu on the selection: *More* of the bar, or `full` for a right-click, which has the bar's actions too. */
  const [menu, setMenu] = useState<{ anchor: Anchor; full: boolean } | null>(null)
  const [rangeDate, setRangeDate] = useState<string | null>(null)
  const [fresh, setFresh] = useState<ReadonlySet<string>>(NO_SELECTION)
  const [pending, setPending] = useState<ReadonlySet<string>>(NO_SELECTION)
  const [removedNote, setRemovedNote] = useState(false)
  const scrollTop = useRef(0)
  const reloadTimer = useRef<number | undefined>(undefined)

  const order = useMemo(() => loadedPhotos(days, byDay), [days, byDay])
  const orderIds = useMemo(() => order.map((p) => p.id), [order])
  const selectedPhotos = useMemo(() => order.filter((p) => selected.has(p.id)), [order, selected])
  const total = useMemo(() => days.reduce((n, d) => n + d.count, 0), [days])

  const fail = useCallback((cause: unknown) => toast({ text: t(errorKey(cause)) }), [toast, t])
  const later = useCallback(() => {
    window.clearTimeout(reloadTimer.current)
    reloadTimer.current = window.setTimeout(reload, RELOAD_DELAY_MS)
  }, [reload])
  useEffect(() => () => window.clearTimeout(reloadTimer.current), [])

  const changed = useCallback(() => {
    later()
    onChanged?.()
  }, [later, onChanged])
  const actions = usePhotoActions(stream, scope, album ?? null, changed)

  const closeMenu = useCallback(() => setMenu(null), [])

  const clear = useCallback(() => {
    setSelected(NO_SELECTION)
    setManual(false)
    anchor.current = null
  }, [])

  // Esc clears the selection wherever focus is (also right after a toolbar button was pressed), unless a field, menu, dialog or the lightbox owns the key.
  const handleEscape = useRef<(event: KeyboardEvent) => void>(() => undefined)
  useEffect(() => {
    handleEscape.current = (event) => {
      if (event.key === 'Escape' && selecting && !openId && !modalOpen() && keyBelongsToSplit(event.target)) clear()
    }
  })
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => handleEscape.current(event)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const pick = useCallback(
    (photo: Photo, mode: PickMode) => {
      setSelected((prev) => {
        if (mode === 'replace') return new Set([photo.id])
        if (mode === 'range') return extendTo(prev, orderIds, anchor.current, photo.id)
        const next = new Set(prev)
        if (!next.delete(photo.id)) next.add(photo.id)
        return next
      })
      if (mode !== 'range') anchor.current = photo.id
    },
    [orderIds],
  )

  const begin = useCallback((photo: Photo) => {
    anchor.current = photo.id
    setSelected((prev) => new Set(prev).add(photo.id))
  }, [])

  // A right-click acts on the selection; on a photo outside it, that photo becomes the selection first.
  const onMenu = useCallback(
    (photo: Photo, anchor: Anchor) => {
      if (!selected.has(photo.id)) pick(photo, 'replace')
      setMenu({ anchor, full: true })
    },
    [selected, pick],
  )

  const onToggleGroup = useCallback((ids: readonly string[]) => setSelected((prev) => toggleGroup(prev, ids)), [])

  const photoSearch = useCallback((photo: Photo) => `?p=${encodeURIComponent(photo.id)}${flat ? '' : `&d=${encodeURIComponent(bucketOf(photo))}`}`, [flat, bucketOf])
  const open = useCallback(
    (photo: Photo) => {
      setClusterScope(null)
      void navigate({ search: photoSearch(photo) }, { state: { lightbox: true } })
    },
    [navigate, photoSearch],
  )
  const jumpTo = useCallback(
    (id: string, day: string) => {
      // A photo of the current list stays in it; any other one moves the lightbox to the library.
      setClusterScope((list) => (list?.some((entry) => entry.id === id) ? list : null))
      void navigate({ search: `?p=${encodeURIComponent(id)}&d=${day}` }, { replace: true, state: { lightbox: true } })
    },
    [navigate],
  )
  const mapApi = useMemo<MapApi>(
    () => ({
      open: (id, scoped) => {
        setClusterScope(scoped)
        const day = scoped.find((entry) => entry.id === id)?.day ?? ''
        void navigate({ search: `?p=${encodeURIComponent(id)}&d=${day}` }, { state: { lightbox: true } })
      },
    }),
    [navigate],
  )

  const step = useCallback(
    (delta: 1 | -1) => {
      const next = ZOOMS[ZOOMS.indexOf(zoom) + (delta === 1 ? -1 : 1)]
      if (next && !flat && !byPlace) setZoom(next)
    },
    [zoom, setZoom, flat, byPlace],
  )

  const onScrollTop = useCallback((y: number) => {
    scrollTop.current = y
  }, [])

  // Live: on the library new images appear at the top (or wait behind a pill when the person is further down); elsewhere the wall is fetched again.
  useStreamEvent('files', (event) => {
    const change = photoChange(event)
    if (!change) return
    if (scope !== 'library') {
      if (change.kind === 'removed' || change.kind === 'changed') stream.remove(new Set([change.id]))
      later()
      return
    }
    if (change.kind === 'added') {
      if (scrollTop.current < TOP_THRESHOLD) {
        later()
        setFresh((prev) => new Set(prev).add(change.id))
        window.setTimeout(() => setFresh((prev) => new Set([...prev].filter((id) => id !== change.id))), FRESH_MS)
      } else setPending((prev) => new Set(prev).add(change.id))
    } else if (change.kind === 'removed' || change.kind === 'changed') {
      stream.remove(new Set([change.id]))
      later()
    } else later()
  })
  useStreamEvent('photos.changed', later)

  const showPending = () => {
    setFresh(pending)
    window.setTimeout(() => setFresh(NO_SELECTION), FRESH_MS)
    setPending(NO_SELECTION)
    gallery.current?.scrollToTop()
    reload()
  }

  // The lightbox lives in the URL (?p=id), so Back closes it and the wall keeps its place.
  const openPhoto = openId ? photoById.get(openId) : undefined
  const neighbor = useCallback(
    (photo: Photo, delta: 1 | -1): Neighbor => {
      if (scopedOnly) return scopedNeighbor(scopedOnly, photoById, photo, delta)
      return flat ? flatNeighbor(order, photo, delta) : neighborOf(days, byDay, photo, delta, bucketOf(photo))
    },
    [flat, order, days, byDay, bucketOf, scopedOnly, photoById],
  )
  const newer = useMemo(() => (openPhoto ? neighbor(openPhoto, -1) : null), [neighbor, openPhoto])
  const older = useMemo(() => (openPhoto ? neighbor(openPhoto, 1) : null), [neighbor, openPhoto])
  const lastOpen = useRef<{ older: Neighbor; newer: Neighbor } | null>(null)
  const { want } = stream

  useEffect(() => {
    if (openPhoto) lastOpen.current = { older, newer }
  }, [openPhoto, older, newer])

  const slots = useMemo(() => {
    if (!openId) return null
    return scopedOnly ? listSlots(scopedOnly, photoById) : bucketSlots(days, byDay, bucketOf)
  }, [openId, scopedOnly, photoById, days, byDay, bucketOf])
  const needStrip = useCallback((buckets: readonly string[]) => want('strip', buckets), [want])
  useEffect(() => {
    if (!openId) want('strip', [])
  }, [openId, want])

  useEffect(() => {
    const pendingDays = [dayHint, ...[newer, older].map((n) => (n && 'pending' in n ? n.pending : null))].filter((d): d is string => !!d)
    want('lightbox', openId ? pendingDays : [])
  }, [openId, dayHint, newer, older, want])

  // The open photo is gone: the day it was in is loaded and no longer has it (removed elsewhere, or a stale link).
  const loadedDay = dayHint ? byDay.has(dayHint) : false
  useEffect(() => {
    if (!openId || openPhoto || stream.status !== 'ready') return
    if (dayHint && !loadedDay) return
    const fallback = lastOpen.current
    lastOpen.current = null
    const next = fallback ? ((fallback.older && 'photo' in fallback.older ? fallback.older : fallback.newer && 'photo' in fallback.newer ? fallback.newer : null)?.photo ?? null) : null
    if (next) {
      setRemovedNote(true)
      void navigate({ search: photoSearch(next) }, { replace: true, state: location.state })
    } else void navigate({ search: '' }, { replace: true })
  }, [openId, openPhoto, dayHint, loadedDay, stream.status, navigate, location.state, photoSearch])

  useEffect(() => {
    if (!removedNote) return
    const timer = window.setTimeout(() => setRemovedNote(false), REMOVED_NOTE_MS)
    return () => window.clearTimeout(timer)
  }, [removedNote, openId])

  const closeLightbox = () => {
    const id = openId
    if ((location.state as { lightbox?: boolean } | null)?.lightbox) void navigate(-1)
    else void navigate({ search: '' }, { replace: true })
    if (id) requestAnimationFrame(() => gallery.current?.reveal(id))
  }

  const goTo = (photo: Photo) => void navigate({ search: photoSearch(photo) }, { replace: true, state: location.state })

  const trashOpen = () => {
    if (!openPhoto) return
    const next = (older && 'photo' in older ? older.photo : null) ?? (newer && 'photo' in newer ? newer.photo : null)
    if (next) goTo(next)
    else void navigate({ search: '' }, { replace: true })
    void actions.trash([openPhoto])
  }

  const hideOpen = () => {
    if (!openPhoto) return
    const next = (older && 'photo' in older ? older.photo : null) ?? (newer && 'photo' in newer ? newer.photo : null)
    if (hideLeaves(scope, !openPhoto.hidden)) {
      if (next) goTo(next)
      else void navigate({ search: '' }, { replace: true })
    }
    void actions.hide([openPhoto], !openPhoto.hidden)
  }

  const makeCover = (photo: Photo) => {
    if (!album) return
    setAlbumCover(album.id, photo.id).then(() => {
      toast({ text: t('al.cover_set') })
      onChanged?.()
    }, fail)
  }

  const showInFolder = (photo: Photo) => void navigate(`/files${photo.folder_id ? `/${encodeURIComponent(photo.folder_id)}` : ''}?select=${encodeURIComponent(photo.id)}`)

  const saver = useSaveFiles()
  const startDownload = (targets: readonly Photo[]) => {
    if (planDownload(targets) === 'archive') setDownloading(true)
    else if (targets.length === 1) downloadFile(targets[0].id)
    else saver.start(targets.map((photo) => ownFile(photo.id, photo.name, photo.mime_type, photo.size_bytes)), () => downloadSelection('zip'))
  }

  const downloadSelection = async (format: ArchiveFormat, watch?: ArchiveWatch) => {
    const { finished } = await downloadArchive(selectedPhotos.map((p) => p.id), format, PHOTOS_FOLDER, watch)
    void finished.then(() => toast({ text: t('download.done') }), fail)
  }

  const uploadImages = useCallback(
    (picked: Picked[]) => {
      const { images, skipped } = onlyImages(picked)
      if (skipped > 0) toast({ text: t('photos.drop.reject') })
      if (images.length === 0) return
      photosDestinations(images).then((destinations) => destinations.forEach((d) => uploads.add({ files: d.images, folders: [] }, { id: d.id, name: d.name })), fail)
    },
    [uploads, fail, toast, t],
  )
  const { dragging, handlers: dropHandlers } = useFileDrop(online && upload, (items) => {
    readDropped(takeDropped(items), new AbortController().signal).then(({ files }) => uploadImages(files), fail)
  })

  const single = selectedPhotos.length === 1 ? selectedPhotos[0] : null
  const rangeText = visibleRangeText(rangeDate, flat || byPlace, INTL_TAGS[locale])
  const allFavorite = selectedPhotos.length > 0 && selectedPhotos.every((p) => p.favorite)
  const unfavorite = scope === 'favorites' || allFavorite
  const unhide = scope === 'hidden' || (selectedPhotos.length > 0 && selectedPhotos.every((p) => p.hidden))
  const none = selected.size === 0
  // What the bar and a right-click offer for the selection.
  type Action = 'album' | 'favorite' | 'hide' | 'remove' | 'trash'
  const actionList: { id: Action; label: string; short?: string; icon: IconName }[] = [
    { id: 'album', label: t('al.add_to'), icon: 'albums' },
    { id: 'favorite', label: t(unfavorite ? 'fav.remove' : 'fav.add'), short: unfavorite ? t('fav.remove_short') : undefined, icon: 'heart' },
    { id: 'hide', label: t(unhide ? 'hid.unhide' : 'hid.hide'), icon: unhide ? 'eye' : 'eyeOff' },
    ...(flat && album ? [{ id: 'remove' as const, label: t('al.remove'), short: t('al.remove_short'), icon: 'minus' as const }] : []),
    { id: 'trash', label: t('photos.trash'), short: t('photos.trash_short'), icon: 'trash' },
  ]
  const act = (id: Action) => {
    if (id === 'album') setAlbumTargets(selectedPhotos.map((p) => p.id))
    else if (id === 'favorite') void actions.favorite(selectedPhotos, !unfavorite).then(clear)
    else if (id === 'hide') void actions.hide(selectedPhotos, !unhide).then(clear)
    else if (id === 'remove') void actions.removeFromAlbum(selectedPhotos).then(clear)
    else void actions.trash(selectedPhotos).then(clear)
  }
  const moreItems: MenuItem[] = [
    { label: t('share.action'), icon: 'share', disabled: !single, onSelect: () => single && setSharing(single) },
    { label: t('download.action'), icon: 'download', onSelect: () => startDownload(selectedPhotos) },
    { label: t('photos.show_in_folder'), icon: 'folder', disabled: !single, onSelect: () => single && showInFolder(single) },
  ]
  const menuItems: MenuItem[] = menu?.full
    ? [...moreItems, ...actionList.map(({ id, label, icon }, i) => ({ label, icon, danger: id === 'trash', separated: i === 0 || id === 'trash', disabled: !online, onSelect: () => act(id) }))]
    : moreItems

  const uploadButton = upload && (
    <>
      <input
        ref={picker}
        type="file"
        accept="image/*"
        multiple
        hidden
        tabIndex={-1}
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          uploadImages(fromInput(event.target.files).files)
          event.target.value = ''
        }}
      />
      <button type="button" className="btn primary" disabled={!online} aria-label={t('photos.upload')} onClick={() => picker.current?.click()}>
        <Icon name="upload" size={18} />
        <span className="btn-label">{t('photos.upload')}</span>
      </button>
    </>
  )

  let body: ReactNode
  if (stream.status === 'loading') body = <WallSkeleton zoom={zoom} label={t('photos.loading')} />
  else if (stream.status === 'error') body = <LoadError error={stream.error} onRetry={reload} />
  else if (total === 0) {
    body = (
      <StateView icon={empty.icon} title={empty.title} text={empty.text}>
        {upload && (
          <button type="button" className="btn primary" disabled={!online} onClick={() => picker.current?.click()}>
            <Icon name="upload" size={18} />
            {t('photos.upload')}
          </button>
        )}
      </StateView>
    )
  }
  else if (map) body = map(mapApi)
  else {
    body = (
      <Gallery
        ref={gallery}
        stream={stream}
        zoom={zoom}
        flat={flat}
        coverId={album?.cover_file_id ?? null}
        selection={selected}
        selecting={selecting}
        fresh={fresh}
        onOpen={open}
        onMenu={onMenu}
        onPick={pick}
        onBegin={begin}
        onToggleGroup={onToggleGroup}
        onZoomStep={step}
        onSelect={setSelected}
        onEmptyClick={() => setSelected(NO_SELECTION)}
        onDragging={setSelectDrag}
        onScrollTop={onScrollTop}
        onVisibleDate={setRangeDate}
        onSelectionGroup={setSelectionGroup}
      />
    )
  }

  const ready = stream.status === 'ready' && total > 0
  return (
    <div className="fpage photos" {...dropHandlers}>
      <div className="photos-main" inert={!!openPhoto}>
        <div className={selecting ? 'bar sel' : 'bar'}>
          {selecting ? (
            <div className="selbar">
              <button type="button" className="ibtn" aria-label={t('photos.deselect')} onClick={clear}>
                <Icon name="x" size={20} />
              </button>
              <span className="count" role={selectDrag ? undefined : 'status'}>
                {selectionGroup ? t('sel.in_group', { count: tn('photos.selected', selected.size), group: selectionGroup }) : tn('photos.selected', selected.size)}
              </span>
              <div className="acts photos-acts">
                {actionList.map(({ id, label, short, icon }) => (
                  <button key={id} type="button" className={id === 'trash' ? 'abtn dng' : 'abtn'} disabled={none || !online} aria-label={label} title={label} onClick={() => act(id)}>
                    <Icon name={icon} size={18} />
                    <span>{(shortLabels && short) || label}</span>
                  </button>
                ))}
                <button
                  type="button"
                  className="abtn"
                  disabled={none}
                  aria-label={t('photos.more')}
                  title={t('photos.more')}
                  aria-haspopup="menu"
                  onClick={(event) => {
                    setMenu({ anchor: event.currentTarget, full: false })
                  }}
                >
                  <Icon name="more" size={18} />
                  <span>{t('photos.more')}</span>
                </button>
              </div>
              <span className="grow" />
              <button type="button" className="btn text photos-done" onClick={clear}>
                {t('photos.done')}
              </button>
            </div>
          ) : (
            <>
              {lead}
              {!flat && !byPlace && !map && (
                <span className="range" aria-hidden="true">
                  {ready ? rangeText : ''}
                </span>
              )}
              <span className="grow" />
              {extra}
              {ready && !flat && !byPlace && !map && <ZoomControl zoom={zoom} onChange={setZoom} />}
              {ready && !map && (
                <button type="button" className="btn plain" onClick={() => setManual(true)}>
                  {t('photos.select')}
                </button>
              )}
              {uploadButton}
            </>
          )}
          <SlideHint selecting={selecting} />
        </div>
        {header}
        <div className="pbody">{body}</div>
        {ready && !selecting && !flat && !byPlace && !map && (
          <div className="zoompill">
            <ZoomControl zoom={zoom} onChange={setZoom} />
          </div>
        )}
        {pending.size > 0 && (
          <button type="button" className="pillnote" role="status" onClick={showPending}>
            <Icon name="arrowUp" size={16} />
            {tn('photos.new', pending.size)}
          </button>
        )}
        {dragging && (
          <div className="drop" aria-hidden="true">
            <div className="in">
              <span className="dz">
                <Icon name="upload" size={40} />
              </span>
              <h2>{t('photos.drop.title')}</h2>
              <p>{t('photos.drop.text')}</p>
            </div>
          </div>
        )}
      </div>

      {openPhoto && slots && (
        <Lightbox
          photo={openPhoto}
          newer={sideOf(newer)}
          older={sideOf(older)}
          slots={slots}
          onNeed={needStrip}
          online={online}
          removed={removedNote}
          onGo={goTo}
          onClose={closeLightbox}
          onTrash={trashOpen}
          onShare={() => setSharing(openPhoto)}
          onShowInFolder={() => showInFolder(openPhoto)}
          onFavorite={() => void actions.favorite([openPhoto], !openPhoto.favorite)}
          onAddToAlbum={() => setAlbumTargets([openPhoto.id])}
          onHide={hideOpen}
          onMakeCover={flat ? () => makeCover(openPhoto) : undefined}
          onOpenInMap={
            onOpenMap
              ? () => {
                  closeLightbox()
                  onOpenMap(openPhoto)
                }
              : undefined
          }
          onJump={onOpenMap ? jumpTo : undefined}
        />
      )}
      {menu && <Menu anchor={menu.anchor} label={t('photos.more')} onClose={closeMenu} items={menuItems} />}
      {sharing && <ShareDialog item={sharing} onClose={() => setSharing(null)} />}
      {albumTargets && (
        <AddToAlbumDialog
          ids={albumTargets}
          onAdded={clear}
          onClose={() => setAlbumTargets(null)}
        />
      )}
      {saver.panel}
      {downloading && selectedPhotos.length > 0 && <DownloadDialog count={selectedPhotos.length} onDownload={downloadSelection} onClose={() => setDownloading(false)} />}
    </div>
  )
}
