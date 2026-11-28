import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import '../photos/photos.css'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { downloadArchive, downloadFile, type ArchiveFormat } from '../api/download'
import { errorKey } from '../api/errors'
import { restoreFromTrash, trashFile } from '../api/files'
import { dayOf, type Photo } from '../api/photos'
import { Icon } from '../components/Icon'
import { LoadError, StateView } from '../components/StateView'
import { DownloadDialog } from '../files/Dialogs'
import { usePreference } from '../files/prefs'
import { INTL_TAGS } from '../i18n/locale'
import { useI18n } from '../i18n/useI18n'
import { photoChange } from '../photos/events'
import { Gallery, type GalleryHandle } from '../photos/Gallery'
import { Lightbox, type Side } from '../photos/Lightbox'
import { PADDING, ZOOM_SPECS, ZOOMS, type Zoom } from '../photos/layout'
import { extendTo, toggleGroup } from '../photos/selection'
import { loadedPhotos, monthYear, neighborOf, type Neighbor } from '../photos/timeline'
import { onlyImages, photosFolderId, PHOTOS_FOLDER } from '../photos/upload'
import { useBreakpoint } from '../photos/useBreakpoint'
import { usePhotoStream } from '../photos/usePhotoStream'
import { ShareDialog } from '../shares/ShareDialog'
import { useStreamEvent } from '../sse/useEventStream'
import { useOnline } from '../shell/useOnline'
import { useToast } from '../toast/useToast'
import { fromDrop, fromInput } from '../upload/collect'
import type { Picked } from '../upload/model'
import { useFileDrop } from '../upload/useFileDrop'
import { useUpload } from '../upload/useUpload'

const TOP_THRESHOLD = 40
const RELOAD_DELAY_MS = 300
const FRESH_MS = 1200
const REMOVED_NOTE_MS = 3000
const NO_SELECTION: ReadonlySet<string> = new Set()

const photoPath = (photo: Photo) => `/photos/${encodeURIComponent(photo.id)}?d=${dayOf(photo)}`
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
function WallSkeleton({ zoom }: { zoom: Zoom }) {
  const { t } = useI18n()
  const bp = useBreakpoint()
  const spec = ZOOM_SPECS[zoom][bp]
  const pad = PADDING[bp]
  const shapes = [[1.5, 0.75, 1.33, 1], [1, 1.78, 0.8], [1.33, 1.5, 1, 0.75, 1.5], [0.75, 1.5, 1.2]]
  return (
    <div className="pskel" role="status" aria-busy="true" aria-label={t('photos.loading')} style={{ paddingInlineStart: pad.start, paddingInlineEnd: pad.end }}>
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

/** Photos mode: every image of the account on one justified, virtualized wall (R-077). */
export function PhotosPage() {
  const { t, tn, locale } = useI18n()
  const toast = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const openId = useParams().id ?? null
  const [params] = useSearchParams()
  const dayHint = params.get('d')
  const online = useOnline()
  const { enqueue } = useUpload()
  const stream = usePhotoStream()
  const { days, byDay, photoById, reload, remove, want } = stream
  const [zoom, setZoom] = usePreference<Zoom>('ch.photos.zoom', 'days', (raw) => (ZOOMS.find((z) => z === raw) ?? undefined))
  const gallery = useRef<GalleryHandle>(null)
  const picker = useRef<HTMLInputElement>(null)

  const [selected, setSelected] = useState<ReadonlySet<string>>(NO_SELECTION)
  const [manual, setManual] = useState(false)
  const anchor = useRef<string | null>(null)
  const selecting = manual || selected.size > 0
  const [downloading, setDownloading] = useState(false)
  const [sharing, setSharing] = useState<Photo | null>(null)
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

  const clear = useCallback(() => {
    setSelected(NO_SELECTION)
    setManual(false)
    anchor.current = null
  }, [])

  const pick = useCallback(
    (photo: Photo, mode: 'toggle' | 'range') => {
      setSelected((prev) => {
        if (mode === 'range') return extendTo(prev, orderIds, anchor.current, photo.id)
        const next = new Set(prev)
        if (!next.delete(photo.id)) next.add(photo.id)
        return next
      })
      if (mode === 'toggle') anchor.current = photo.id
    },
    [orderIds],
  )

  const begin = useCallback((photo: Photo) => {
    anchor.current = photo.id
    setSelected((prev) => new Set(prev).add(photo.id))
  }, [])

  const selectLoaded = useCallback(() => setSelected(new Set(orderIds)), [orderIds])
  const onToggleGroup = useCallback((ids: readonly string[]) => setSelected((prev) => toggleGroup(prev, ids)), [])

  const open = useCallback((photo: Photo) => navigate(photoPath(photo), { state: { lightbox: true } }), [navigate])

  const step = useCallback(
    (delta: 1 | -1) => {
      const next = ZOOMS[ZOOMS.indexOf(zoom) + (delta === 1 ? -1 : 1)]
      if (next) setZoom(next)
    },
    [zoom, setZoom],
  )

  const onScrollTop = useCallback((y: number) => {
    scrollTop.current = y
  }, [])

  // Live: new images appear at the top (or wait behind a pill when the person is further down); deleted ones leave.
  useStreamEvent('files', (event) => {
    const change = photoChange(event)
    if (!change) return
    if (change.kind === 'added') {
      if (scrollTop.current < TOP_THRESHOLD) {
        later()
        setFresh((prev) => new Set(prev).add(change.id))
        window.setTimeout(() => setFresh((prev) => new Set([...prev].filter((id) => id !== change.id))), FRESH_MS)
      } else setPending((prev) => new Set(prev).add(change.id))
    } else if (change.kind === 'removed' || change.kind === 'changed') {
      remove(new Set([change.id]))
      setSelected((prev) => (prev.has(change.id) ? new Set([...prev].filter((id) => id !== change.id)) : prev))
      later()
    } else later()
  })

  const showPending = () => {
    setFresh(pending)
    window.setTimeout(() => setFresh(NO_SELECTION), FRESH_MS)
    setPending(NO_SELECTION)
    gallery.current?.scrollToTop()
    reload()
  }

  // The lightbox lives in the URL (/photos/:id?d=day), so Back closes it and the wall keeps its place.
  const openPhoto = openId ? photoById.get(openId) : undefined
  const newer = useMemo(() => (openPhoto ? neighborOf(days, byDay, openPhoto, -1) : null), [days, byDay, openPhoto])
  const older = useMemo(() => (openPhoto ? neighborOf(days, byDay, openPhoto, 1) : null), [days, byDay, openPhoto])
  const lastOpen = useRef<{ older: Neighbor; newer: Neighbor } | null>(null)

  useEffect(() => {
    if (openPhoto) lastOpen.current = { older, newer }
  }, [openPhoto, older, newer])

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
      void navigate(photoPath(next), { replace: true, state: location.state })
    } else void navigate('/photos', { replace: true })
  }, [openId, openPhoto, dayHint, loadedDay, stream.status, navigate, location.state])

  useEffect(() => {
    if (!removedNote) return
    const timer = window.setTimeout(() => setRemovedNote(false), REMOVED_NOTE_MS)
    return () => window.clearTimeout(timer)
  }, [removedNote, openId])

  const closeLightbox = () => {
    const id = openId
    if ((location.state as { lightbox?: boolean } | null)?.lightbox) void navigate(-1)
    else void navigate('/photos', { replace: true })
    if (id) requestAnimationFrame(() => gallery.current?.reveal(id))
  }

  const goTo = (photo: Photo) => void navigate(photoPath(photo), { replace: true, state: location.state })

  const trash = useCallback(
    async (targets: readonly Photo[]) => {
      const results = await Promise.allSettled(targets.map((p) => trashFile(p.id)))
      const done = targets.filter((_, i) => results[i].status === 'fulfilled')
      const failed = results.find((r) => r.status === 'rejected')
      if (failed) fail(failed.reason)
      clear()
      if (done.length === 0) return
      remove(new Set(done.map((p) => p.id)))
      later()
      toast({
        text: tn('photos.trashed', done.length),
        action: {
          label: t('files.undo'),
          run: () => {
            Promise.all(done.map((p) => restoreFromTrash(p.id)))
              .catch(fail)
              .finally(reload)
          },
        },
      })
    },
    [fail, clear, remove, later, toast, tn, t, reload],
  )

  const trashOpen = () => {
    if (!openPhoto) return
    const next = (older && 'photo' in older ? older.photo : null) ?? (newer && 'photo' in newer ? newer.photo : null)
    if (next) goTo(next)
    else void navigate('/photos', { replace: true })
    void trash([openPhoto])
  }

  const showInFolder = (photo: Photo) => void navigate(`/files${photo.folder_id ? `/${encodeURIComponent(photo.folder_id)}` : ''}?select=${encodeURIComponent(photo.id)}`)

  const startDownload = (targets: readonly Photo[]) => {
    if (targets.length === 1) downloadFile(targets[0].id)
    else setDownloading(true)
  }

  const downloadSelection = async (format: ArchiveFormat) => {
    const { finished } = await downloadArchive(selectedPhotos.map((p) => p.id), format, PHOTOS_FOLDER)
    void finished.then(() => toast({ text: t('download.done') }), fail)
  }

  const upload = useCallback(
    (picked: Picked[]) => {
      const { images, skipped } = onlyImages(picked)
      if (skipped > 0) toast({ text: t('photos.drop.reject') })
      if (images.length === 0) return
      photosFolderId().then((id) => enqueue(images, { id, name: PHOTOS_FOLDER }), fail)
    },
    [enqueue, fail, toast, t],
  )
  const { dragging, handlers: dropHandlers } = useFileDrop(online, (items) => {
    fromDrop(items).then(upload, fail)
  })

  const single = selectedPhotos.length === 1 ? selectedPhotos[0] : null
  const rangeText = rangeDate ? monthYear(rangeDate, INTL_TAGS[locale]) : ''

  const uploadButton = (
    <>
      <input
        ref={picker}
        type="file"
        accept="image/*"
        multiple
        hidden
        tabIndex={-1}
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          upload(fromInput(event.target.files))
          event.target.value = ''
        }}
      />
      <button type="button" className="btn primary" disabled={!online} onClick={() => picker.current?.click()}>
        <Icon name="upload" size={18} />
        <span className="btn-label">{t('photos.upload')}</span>
      </button>
    </>
  )

  let body: ReactNode
  if (stream.status === 'loading') body = <WallSkeleton zoom={zoom} />
  else if (stream.status === 'error') body = <LoadError error={stream.error} onRetry={reload} />
  else if (total === 0) {
    body = (
      <StateView icon="image" title={t('photos.empty.title')} text={t('photos.empty.text')}>
        <button type="button" className="btn primary" disabled={!online} onClick={() => picker.current?.click()}>
          <Icon name="upload" size={18} />
          {t('photos.upload')}
        </button>
      </StateView>
    )
  } else {
    body = (
      <Gallery
        ref={gallery}
        stream={stream}
        zoom={zoom}
        selection={selected}
        selecting={selecting}
        fresh={fresh}
        onOpen={open}
        onPick={pick}
        onBegin={begin}
        onToggleGroup={onToggleGroup}
        onZoomStep={step}
        onClear={clear}
        onSelectLoaded={selectLoaded}
        onScrollTop={onScrollTop}
        onVisibleDate={setRangeDate}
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
              <span className="count" role="status">
                {tn('photos.selected', selected.size)}
              </span>
              <div className="acts photos-acts">
                <button type="button" className="abtn" disabled={!single} onClick={() => single && setSharing(single)}>
                  <Icon name="share" size={18} />
                  <span>{t('share.action')}</span>
                </button>
                <button type="button" className="abtn" disabled={selected.size === 0} onClick={() => startDownload(selectedPhotos)}>
                  <Icon name="download" size={18} />
                  <span>{t('download.action')}</span>
                </button>
                <button type="button" className="abtn" disabled={!single} onClick={() => single && showInFolder(single)}>
                  <Icon name="folder" size={18} />
                  <span>{t('photos.show_in_folder')}</span>
                </button>
                <button type="button" className="abtn dng" disabled={selected.size === 0} onClick={() => void trash(selectedPhotos)}>
                  <Icon name="trash" size={18} />
                  <span>{t('photos.trash')}</span>
                </button>
              </div>
              <span className="grow" />
              <button type="button" className="btn text photos-done" onClick={clear}>
                {t('photos.done')}
              </button>
            </div>
          ) : (
            <>
              <h1>{t('photos.title')}</h1>
              <span className="range" aria-hidden="true">
                {ready ? rangeText : ''}
              </span>
              <span className="grow" />
              {ready && <ZoomControl zoom={zoom} onChange={setZoom} />}
              {ready && (
                <button type="button" className="btn plain" onClick={() => setManual(true)}>
                  {t('photos.select')}
                </button>
              )}
              {uploadButton}
            </>
          )}
        </div>
        <div className="pbody">{body}</div>
        {ready && !selecting && (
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

      {openPhoto && (
        <Lightbox
          photo={openPhoto}
          newer={sideOf(newer)}
          older={sideOf(older)}
          online={online}
          removed={removedNote}
          onGo={goTo}
          onClose={closeLightbox}
          onTrash={trashOpen}
          onShare={() => setSharing(openPhoto)}
          onShowInFolder={() => showInFolder(openPhoto)}
        />
      )}
      {sharing && <ShareDialog item={sharing} onClose={() => setSharing(null)} />}
      {downloading && selectedPhotos.length > 0 && <DownloadDialog count={selectedPhotos.length} onDownload={downloadSelection} onClose={() => setDownloading(false)} />}
    </div>
  )
}
