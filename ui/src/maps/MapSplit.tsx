import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useNavigate } from 'react-router'
import { downloadArchive, downloadFile, ownFile, planDownload, type ArchiveFormat, type ArchiveWatch } from '../api/download'
import { errorKey } from '../api/errors'
import { batchTrash } from '../api/collections'
import type { Bounds, MapPoint } from '../api/photos'
import { restoreTrashItem } from '../api/trash'
import { AddToAlbumDialog } from '../collections/AddToAlbumDialog'
import { Icon } from '../components/Icon'
import { modalOpen } from '../components/modal'
import type { Anchor } from '../components/floating'
import { Menu } from '../components/Menu'
import { StateView } from '../components/StateView'
import { DownloadDialog } from '../files/Dialogs'
import { useSaveFiles } from '../files/useSaveFiles'
import { usePreference } from '../files/prefs'
import { useI18n } from '../i18n/useI18n'
import type { PickMode } from '../photos/Gallery'
import { useBreakpoint } from '../photos/useBreakpoint'
import type { MapApi } from '../photos/Wall'
import { extendTo, toggleGroup } from '../photos/selection'
import { PHOTOS_FOLDER } from '../photos/upload'
import { ShareDialog } from '../shares/ShareDialog'
import { useStreamEvent } from '../sse/useEventStream'
import { useOnline } from '../shell/useOnline'
import { useToast } from '../toast/useToast'
import { AreaActions, AreaBar, type AreaBarProps } from './AreaBar'
import { AreaGrid } from './AreaGrid'
import type { AreaEntry } from './areaLayout'
import { photosInArea, WORLD } from './area'
import type { Pin, Placed } from './cluster'
import type { MapController, MapSnapshot } from './controller'
import { firstOf, markPins, outsideCount, pinHolding } from './link'
import { MapPane, type MapPaneHandle } from './MapPane'
import type { LatLng } from './mercator'
import type { PlaceSource } from './names'
import { PhotoSheet } from './PhotoSheet'
import { heldArea, keyBelongsToSplit } from './sheetHold'
import type { Snap } from './sheetSnap'
import { PlaceCard } from './PlaceCard'
import { clickRadiusM, NEAR_CITY_M, nearestPhoto, photosWithin, subjectFromRoad, subjectOfPhotos, type PlaceSubject } from './place'
import type { MapProvider } from './provider'
import { SplitDivider } from './SplitDivider'
import { clampGrid, GRID_DEFAULT } from './splitWidth'
import { useAreaItems } from './useAreaItems'
import './split.css'

/** The layout follows the width it has, not the device: side by side from here on (design/photos-map-spec.md section 13.1). */
const WIDE_PX = 720
const SETTLE_MS = 150
const NO_IDS: ReadonlySet<string> = new Set()
const EMPTY: MapSnapshot = { status: 'loading', view: { lat: 0, lng: 0, zoom: 2 }, size: { w: 0, h: 0 }, pins: [], bounds: null }
const noSubscribe = () => () => undefined

/** What the docked place card is about: a pin, a cluster, or a point of the map. The ids tie it to its photos, not to a pin, so it survives a pan. */
interface OpenPlace {
  subject: PlaceSubject
  photos: readonly Placed[]
  ids: ReadonlySet<string>
  spot: LatLng | null
  source: PlaceSource | null
  keyboard: boolean
}

const sourceOf = (photo: Placed): PlaceSource => ({ id: photo.id, day: photo.taken_at.slice(0, 10) })
const placeOfPin = (pin: Pin, keyboard: boolean): OpenPlace => ({ subject: subjectOfPhotos(pin.photos), photos: pin.photos, ids: new Set(pin.photos.map((p) => p.id)), spot: null, source: sourceOf(pin.photos[0]), keyboard })

/** The value after `delay` ms without a change: the grid follows the map once it has stopped. */
function useSettled<T>(value: T, delay: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])
  return settled
}

function useWidth(): [(element: HTMLElement | null) => void, { w: number; h: number }] {
  const [size, setSize] = useState({ w: 0, h: 0 })
  const observer = useRef<ResizeObserver | null>(null)
  const ref = useCallback((element: HTMLElement | null) => {
    observer.current?.disconnect()
    if (!element) return
    const measure = () => setSize({ w: element.clientWidth, h: element.clientHeight })
    measure()
    observer.current = new ResizeObserver(measure)
    observer.current.observe(element)
  }, [])
  return [ref, size]
}

interface Props {
  provider: MapProvider
  /** Every geotagged photo of the account, newest first. */
  points: readonly MapPoint[]
  api: MapApi
  focusId: string | null
  noLocation: number
  onBrowsePlace: () => void
  /** Photos were trashed or restored here: fetch the points again. */
  onChanged: () => void
}

/**
 * The Map view: the map and a grid of the photos in its visible area (design/photos-map-spec.md section 13). The map
 * is the filter, the grid is the content; whatever is pointed at on one side lights up on the other, and selection
 * happens in the grid, by photo id, so it survives every pan and zoom.
 */
export function MapSplit({ provider, points, api, focusId, noLocation, onBrowsePlace, onChanged }: Props) {
  const { t, tn } = useI18n()
  const toast = useToast()
  const navigate = useNavigate()
  const online = useOnline()
  const [rootRef, box] = useWidth()
  const wide = box.w >= WIDE_PX
  const phone = !wide
  const floating = useBreakpoint() === 'phone' && phone
  const pane = useRef<MapPaneHandle>(null)
  const [controller, setController] = useState<MapController | null>(null)
  const snapshot = useSyncExternalStore(controller?.subscribe ?? noSubscribe, () => controller?.getSnapshot() ?? EMPTY)
  const { pins, status } = snapshot

  const [gone, setGone] = useState<{ points: readonly MapPoint[]; ids: ReadonlySet<string> }>({ points, ids: NO_IDS })
  const hidden = gone.points === points ? gone.ids : NO_IDS
  const visible = useMemo(() => (hidden.size === 0 ? points : points.filter((p) => !hidden.has(p.id))), [points, hidden])

  // The area: what the map shows once it has stopped moving. Without a map the grid shows every geotagged photo.
  const down = status === 'rejected' || (status === 'failed' && online)
  const settled = useSettled(snapshot.bounds, SETTLE_MS)
  const [held, setHeld] = useState<Bounds | null>(null)
  const bounds = down ? WORLD : (held ?? settled)
  const areaPoints = useMemo(() => (bounds ? photosInArea(visible, bounds) : []), [visible, bounds])
  const entries = useMemo<AreaEntry[]>(() => areaPoints.map((p) => ({ id: p.id, day: p.taken_at.slice(0, 10) })), [areaPoints])
  const order = useMemo(() => entries.map((e) => e.id), [entries])
  const areaIds = useMemo(() => new Set(order), [order])
  const { items, onVisible, refresh } = useAreaItems(bounds)

  const [open, setOpen] = useState<OpenPlace | null>(null)
  const [placeName, setPlaceName] = useState('')
  const [hot, setHot] = useState<ReadonlySet<string>>(NO_IDS)
  const [reveal, setReveal] = useState<{ id: string; n: number } | null>(null)
  const [selection, setSelection] = useState<ReadonlySet<string>>(NO_IDS)
  const [manual, setManual] = useState(false)
  const [selectDrag, setSelectDrag] = useState(false)
  const anchor = useRef<string | null>(null)
  const selecting = manual || selection.size > 0
  const [snap, setSnapState] = useState<Snap>(1)
  // Collapsed and selecting, the action bar floats over the map and the map's chip and controls stand above it.
  const lifted = floating && selecting && snap === 0
  const setSnap = (next: Snap) => {
    setHeld((prev) => heldArea(prev, settled, { snap: next }))
    setSnapState(next)
  }
  const [gridPref, setGridPref] = usePreference<number>('photos.split', GRID_DEFAULT, (raw) => (Number.isFinite(Number(raw)) ? Number(raw) : undefined))
  const [gridLive, setGridLive] = useState<number | null>(null)
  const gridWidth = clampGrid(gridLive ?? gridPref, box.w)
  const [sharing, setSharing] = useState<{ id: string; name: string } | null>(null)
  const [albumTargets, setAlbumTargets] = useState<readonly string[] | null>(null)
  const [downloading, setDownloading] = useState(false)
  const [moreMenu, setMoreMenu] = useState<Anchor | null>(null)

  const fail = useCallback((cause: unknown) => toast({ text: t(errorKey(cause)) }), [toast, t])
  const marks = useMemo(() => markPins(pins, hot, open?.ids ?? NO_IDS, selection), [pins, hot, open, selection])

  // Photos changed elsewhere (uploaded, trashed, moved): the pins and the grid are fetched again.
  const changeTimer = useRef<number | undefined>(undefined)
  useStreamEvent('files', () => {
    window.clearTimeout(changeTimer.current)
    changeTimer.current = window.setTimeout(() => {
      onChanged()
      refresh()
    }, 300)
  })
  useEffect(() => () => window.clearTimeout(changeTimer.current), [])

  // While photos are being selected the map stays where it is, whatever resizes around it.
  useEffect(() => {
    if (selecting) controller?.keepView()
  }, [selecting, controller])

  const clear = useCallback(() => {
    setSelection(NO_IDS)
    setManual(false)
    anchor.current = null
  }, [])
  const closeCard = useCallback(
    (refocus = true) => {
      setOpen(null)
      if (refocus) pane.current?.focus(open && controller ? (pinHolding(controller.getSnapshot().pins, open.ids)?.key ?? null) : null)
    },
    [open, controller],
  )

  const pick = useCallback(
    (id: string, mode: PickMode) => {
      setSelection((prev) => {
        if (mode === 'replace') return new Set([id])
        if (mode === 'range') return extendTo(prev, order, anchor.current, id)
        return toggleGroup(prev, [id])
      })
      if (mode !== 'range') anchor.current = id
    },
    [order],
  )
  const begin = useCallback((id: string) => {
    anchor.current = id
    setSelection((prev) => new Set(prev).add(id))
  }, [])
  const selectArea = useCallback(() => setSelection((prev) => new Set([...prev, ...order])), [order])
  const selectPin = useCallback((pin: Pin) => setSelection((prev) => toggleGroup(prev, pin.photos.map((p) => p.id))), [])

  const openPin = (pin: Pin, keyboard: boolean) => {
    const same = open && pinHolding(pins, open.ids) === pin && !open.spot
    if (same) {
      closeCard()
      return
    }
    const place = placeOfPin(pin, keyboard)
    setOpen(place)
    const target = firstOf(order, place.ids)
    if (target) setReveal((prev) => ({ id: target, n: (prev?.n ?? 0) + 1 }))
    if (phone && snap === 0) setSnap(1)
  }
  const openSpot = (road: LatLng, keyboard: boolean) => {
    if (!controller) return
    const nearest = nearestPhoto(controller.photos, road, NEAR_CITY_M)
    const near = photosWithin(controller.photos, road, clickRadiusM(road, controller.getSnapshot().view))
    setOpen({ subject: subjectFromRoad(road), photos: near, ids: new Set(near.map((p) => p.id)), spot: road, source: nearest && sourceOf(nearest), keyboard })
    if (phone && snap === 0) setSnap(1)
  }
  const focusedPin = useCallback((pin: Pin) => {
    const place = placeOfPin(pin, false)
    setOpen(place)
    setReveal((prev) => ({ id: pin.photos[0].id, n: (prev?.n ?? 0) + 1 }))
  }, [])

  const openPhoto = (id: string) => api.open(id, entries)

  const trash = async () => {
    const ids = [...selection]
    let refs
    try {
      refs = await batchTrash(ids)
    } catch (cause) {
      fail(cause)
      return
    }
    setGone({ points, ids: new Set([...hidden, ...ids]) })
    clear()
    onChanged()
    toast({
      text: tn('photos.trashed', ids.length),
      action: {
        label: t('files.undo'),
        run: () =>
          void Promise.all(refs.map((ref) => restoreTrashItem(ref.trash_id))).then(
            () => {
              setGone((prev) => ({ points: prev.points, ids: new Set([...prev.ids].filter((id) => !ids.includes(id))) }))
              setSelection(new Set(ids))
              onChanged()
            },
            fail,
          ),
      },
    })
  }
  const single = selection.size === 1 ? [...selection][0] : null
  const saver = useSaveFiles()
  const download = () => {
    const picked = [...selection].flatMap((id) => items.get(id) ?? [])
    // A photo whose details are not loaded has no known size: the archive is the safe way.
    if (picked.length < selection.size || planDownload(picked) === 'archive') setDownloading(true)
    else if (single) downloadFile(single)
    else saver.start(picked.map((photo) => ownFile(photo.id, photo.name, photo.mime_type, photo.size_bytes)), () => downloadSelection('zip'))
  }
  const downloadSelection = async (format: ArchiveFormat, watch?: ArchiveWatch) => {
    const { finished } = await downloadArchive([...selection], format, PHOTOS_FOLDER, watch)
    void finished.then(() => toast({ text: t('download.done') }), fail)
  }
  const singlePhoto = single ? items.get(single) : undefined

  /** Esc peels one layer (the selection, then the open place); Cmd/Ctrl+A selects the area. Returns whether the key was used. */
  const handleKey = (event: { key: string; metaKey: boolean; ctrlKey: boolean; target: EventTarget | null; preventDefault: () => void }): boolean => {
    if (modalOpen()) return false
    if (event.key === 'Escape' && (selecting || open)) {
      if (selecting) clear()
      else closeCard()
      return true
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a' && !(event.target as Element).closest('input, textarea')) {
      event.preventDefault()
      selectArea()
      return true
    }
    return false
  }
  // Focus can be nowhere (the button that was pressed went away): the keys still work then.
  const latest = useRef(handleKey)
  useEffect(() => {
    latest.current = handleKey
  })
  useEffect(() => {
    const onWindowKey = (event: globalThis.KeyboardEvent) => {
      if (keyBelongsToSplit(event.target)) latest.current(event)
    }
    window.addEventListener('keydown', onWindowKey)
    return () => window.removeEventListener('keydown', onWindowKey)
  }, [])

  const known = bounds !== null
  const bar: AreaBarProps = {
    count: known ? order.length : null,
    all: down,
    narrow: phone,
    floating,
    selected: selection.size,
    quiet: selectDrag,
    outside: outsideCount(selection, areaIds),
    onShowOutside: () => controller?.fitPhotos(selection),
    allSelected: order.length > 0 && order.every((id) => selection.has(id)),
    manual,
    online,
    canShare: single !== null,
    onSelectArea: selectArea,
    onManual: () => setManual(true),
    onClear: clear,
    onCountClick: () => phone && setSnap(snap === 2 ? 1 : 2),
    onAlbum: () => setAlbumTargets([...selection]),
    onDownload: download,
    onShare: () => single && setSharing({ id: single, name: singlePhoto?.name ?? t('split.photo_n', { i: 1 }) }),
    onTrash: () => void trash(),
    onMore: setMoreMenu,
  }
  const header = <AreaBar {...bar} />

  const openPinNow = open && !open.spot && controller ? pinHolding(pins, open.ids) : null
  const card = open && (
    <PlaceCard
      docked
      compact={phone && snap !== 2}
      subject={open.subject}
      nearby={open.spot !== null}
      photos={open.photos}
      source={open.source}
      provider={provider}
      lookup={provider}
      online={online}
      keyboard={open.keyboard}
      onClose={() => closeCard()}
      onName={setPlaceName}
      onZoomIn={openPinNow && controller?.zoomTarget(openPinNow) ? () => {
        controller?.zoomToPin(openPinNow)
        setOpen(null)
      } : undefined}
    />
  )

  const body = !known ? (
    <div className="ag-skel" role="status" aria-label={t('split.loading')}>
      {Array.from({ length: 24 }, (_, i) => (
        <span key={i} />
      ))}
    </div>
  ) : order.length === 0 ? (
    <StateView icon="image" title={t('split.empty_title')} text={t('split.empty_text')}>
      <button type="button" className="btn tint" onClick={() => controller?.fitAll()}>
        {t('map.fit')}
      </button>
    </StateView>
  ) : (
    <AreaGrid
      entries={entries}
      items={items}
      selection={selection}
      selecting={selecting}
      highlight={open?.ids ?? NO_IDS}
      hot={hot}
      reveal={reveal}
      phone={phone}
      onVisible={onVisible}
      onOpen={openPhoto}
      onPick={pick}
      onBegin={begin}
      onSelect={setSelection}
      onDragging={setSelectDrag}
      onHot={setHot}
      onEmptyClick={() => setSelection(NO_IDS)}
      onSelectArea={selectArea}
      onDelete={() => void trash()}
    />
  )
  const gridPane = (
    <>
      {header}
      {down && (
        <div className="sp-warn" role="status">
          <Icon name="alert" size={16} />
          {t('split.err_banner')}
        </div>
      )}
      {card}
      <div className="sp-grid">{body}</div>
    </>
  )

  const mapPane = (
    <MapPane
      ref={pane}
      provider={provider}
      points={visible}
      focusId={focusId}
      noLocation={noLocation}
      phone={phone}
      lifted={lifted}
      marks={marks}
      spot={open?.spot ?? null}
      onController={setController}
      onBrowsePlace={onBrowsePlace}
      onPin={openPin}
      onPinSelect={selectPin}
      onPinHot={(pin) => setHot(pin ? new Set(pin.photos.map((p) => p.id)) : NO_IDS)}
      onSpot={openSpot}
      onFocused={focusedPin}
    />
  )

  return (
    <div ref={rootRef} className={wide ? 'sp wide' : lifted ? 'sp narrow lifted' : 'sp narrow'} onKeyDown={(event) => handleKey(event) && event.stopPropagation()}>
      <div className="sr-only" role="status">
        {open && open.ids.size > 0 ? t('split.hl_live', { n: open.ids.size, place: placeName }) : ''}
      </div>
      {wide ? (
        <>
          <div className="sp-map">{mapPane}</div>
          <SplitDivider width={gridWidth} total={box.w} onChange={setGridLive} onCommit={(w) => (setGridPref(w), setGridLive(null))} />
          <section className="sp-pane" style={{ width: gridWidth }}>
            {gridPane}
          </section>
        </>
      ) : (
        <>
          <div className="sp-map" style={{ visibility: snap === 2 ? 'hidden' : undefined }}>
            {mapPane}
          </div>
          <PhotoSheet snap={snap} onSnap={setSnap} onDragStart={() => setHeld((prev) => heldArea(prev, settled, { drag: true }))} total={box.h} header={header}>
            {down && (
              <div className="sp-warn" role="status">
                <Icon name="alert" size={16} />
                {t('split.err_banner')}
              </div>
            )}
            {card}
            <div className="sp-grid">{body}</div>
          </PhotoSheet>
          {floating && selecting && <AreaActions {...bar} collapsed={snap === 0} />}
        </>
      )}
      {moreMenu && (
        <Menu
          anchor={moreMenu}
          label={t('photos.more')}
          onClose={() => setMoreMenu(null)}
          items={[{ label: t('photos.show_in_folder'), icon: 'folder', disabled: !singlePhoto, onSelect: () => singlePhoto && void navigate(`/files${singlePhoto.folder_id ? `/${encodeURIComponent(singlePhoto.folder_id)}` : ''}?select=${encodeURIComponent(singlePhoto.id)}`) }]}
        />
      )}
      {sharing && <ShareDialog item={sharing} onClose={() => setSharing(null)} />}
      {albumTargets && (
        <AddToAlbumDialog
          ids={albumTargets}
          onClose={() => {
            setAlbumTargets(null)
            clear()
          }}
        />
      )}
      {saver.panel}
      {downloading && selection.size > 0 && <DownloadDialog count={selection.size} onDownload={downloadSelection} onClose={() => setDownloading(false)} />}
    </div>
  )
}
