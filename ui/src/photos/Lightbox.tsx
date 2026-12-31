import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { downloadUrl, thumbnailUrl } from '../api/files'
import type { Photo } from '../api/photos'
import { Icon } from '../components/Icon'
import { useBackdropClose } from '../components/useBackdropClose'
import type { Anchor } from '../components/floating'
import { Menu, type MenuItem } from '../components/Menu'
import { INTL_TAGS } from '../i18n/locale'
import { formatCoords, placeParts } from '../maps/format'
import { Directions } from '../maps/DirectionsLink'
import { LightboxCard } from '../maps/LightboxCard'
import { MiniMap } from '../maps/MiniMap'
import { useMaps } from '../maps/useMaps'
import { useCopy } from '../copy/useCopy'
import type { MessageKey } from '../i18n/messages/en'
import { useI18n } from '../i18n/useI18n'
import { fitBox } from './layout'
import { Strip } from './Strip'
import type { Slots } from './stripSlots'
import { useBreakpoint, useShort } from './useBreakpoint'

const COMMIT_FRACTION = 0.25
const COMMIT_VELOCITY = 0.5 // px per ms
const EDGE_RESISTANCE = 0.25
const AXIS_SLOP = 8
const CLOSE_DRAG = 120
const FADE_DRAG = 400
const TRAVEL_MS = 350
const SLOW_MS = 800
const LARGE_EDGE = 2048
const PANEL_W = 320
/** Without a strip the photo sits in the middle, this far from the top and bottom. */
const ALONE = { wide: 65, phone: 95 }

const SOURCE_TEXT: Record<Photo['taken_source'], MessageKey> = { exif: 'photos.src.exif', mtime: 'photos.src.modified', upload: 'photos.src.uploaded', import: 'photos.src.import' }

/** The photo next to the open one: loaded, still being fetched, or none. */
export type Side = Photo | 'pending' | null

interface Props {
  photo: Photo
  /** The newer photo (left arrow, swipe right). */
  newer: Side
  /** The older photo (right arrow, swipe left). */
  older: Side
  /** The photos of the view it was opened from, for the strip. */
  slots: Slots
  /** The strip asks for the buckets whose photos it shows. */
  onNeed: (buckets: readonly string[]) => void
  online: boolean
  /** The open photo was removed elsewhere: it stays until the person moves on. */
  removed: boolean
  onGo: (photo: Photo) => void
  onClose: () => void
  onTrash: () => void
  onShare: () => void
  onShowInFolder: () => void
  onFavorite: () => void
  onAddToAlbum: () => void
  onHide: () => void
  /** Present in a manual album: makes this photo the album's cover. */
  onMakeCover?: () => void
  /** Present where the photos can be shown on the Map view (the library): the Place block's map opens it at this photo. */
  onOpenInMap?: () => void
  /** Present where the card's other photos belong to this view (the library): a tap in the place card moves the lightbox there. */
  onJump?: (id: string, day: string) => void
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function Slide({ photo, box, current, onFail }: { photo: Photo; box: { w: number; h: number }; current: boolean; onFail: (id: string) => void }) {
  const { t, bytes } = useI18n()
  const [loaded, setLoaded] = useState(false)
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (loaded || !current) return
    const timer = window.setTimeout(() => setSlow(true), SLOW_MS)
    return () => window.clearTimeout(timer)
  }, [loaded, current])

  if (photo.width === null || photo.height === null) {
    return (
      <div className="lb-card">
        <span className="tile" aria-hidden="true">
          <Icon name="image" size={34} />
        </span>
        <h2>{t('photos.cant_show.title')}</h2>
        <p>{t('photos.cant_show.text', { name: photo.name })}</p>
        <a className="btn primary" href={downloadUrl(photo.id)} download={photo.name}>
          <Icon name="download" size={16} />
          {t('photos.download_size', { size: bytes(photo.size_bytes) })}
        </a>
      </div>
    )
  }
  const fit = fitBox(photo.width, photo.height, box.w, box.h, LARGE_EDGE)
  return (
    <div className="lb-box" style={{ width: fit.w, height: fit.h, backgroundImage: `url(${thumbnailUrl(photo.id, 512)})` }}>
      <img
        src={thumbnailUrl(photo.id, LARGE_EDGE)}
        alt={photo.name}
        draggable={false}
        className={loaded ? 'in' : undefined}
        onLoad={() => setLoaded(true)}
        onError={() => onFail(photo.id)}
      />
      {slow && !loaded && <Icon name="spinner" size={24} className="spin lb-spin" />}
    </div>
  )
}

/** Full-screen viewer over the photo stream: swipe, arrows, keyboard, info panel (design/photos-spec.md section 8). */
export function Lightbox({ photo, newer, older, slots, onNeed, online, removed, onGo, onClose, onTrash, onShare, onShowInFolder, onFavorite, onAddToAlbum, onHide, onMakeCover, onOpenInMap, onJump }: Props) {
  const { t, locale, bytes } = useI18n()
  const tag = INTL_TAGS[locale]
  const bp = useBreakpoint()
  const short = useShort()
  const phone = bp === 'phone' && !short
  const index = slots.indexOf(photo)
  const strip = index >= 0 && slots.total > 1
  // The room above and below the photo: the bars and the strip (design/photos-spec.md 8.1).
  const alone = phone ? ALONE.phone : ALONE.wide
  const top = !strip ? alone : short ? 56 : 72
  const bottom = !strip ? alone : short ? 64 : phone ? 160 : 96
  const root = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const backdrop = useRef<HTMLDivElement>(null)
  const gesture = useRef<{ x: number; y: number; t: number; axis: 'x' | 'y' | null; dx: number; dy: number } | null>(null)
  const [info, setInfo] = useState(false)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [failed, setFailed] = useState<string | null>(null)
  const [menu, setMenu] = useState<Anchor | null>(null)
  const [card, setCard] = useState<{ keyboard: boolean } | null>(null)
  const backdropClose = useBackdropClose(() => (card ? setCard(null) : onClose()))
  const maps = useMaps()
  const { copy, manual } = useCopy()

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    root.current?.focus()
    return () => {
      if (previous?.isConnected) previous.focus({ preventScroll: true })
    }
  }, [])

  // The info panel or the place card unmounting with focus inside it drops focus to BODY, where Esc and the arrows no longer reach the dialog.
  useEffect(() => {
    if (root.current && !root.current.contains(document.activeElement)) root.current.focus({ preventScroll: true })
  }, [info, card, photo.id])

  useEffect(() => {
    const element = stage.current
    if (!element) return
    const measure = () => setSize({ w: element.clientWidth, h: element.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // After the stream moved on to the neighbour, the track starts from the middle again.
  useLayoutEffect(() => {
    if (!track.current) return
    track.current.style.transition = 'none'
    track.current.style.transform = ''
  }, [photo.id])

  // Beside the photo there is room for the arrows; in a narrow stage the photo comes first and they lie over it.
  const box = { w: Math.max(1, size.w - (phone ? 0 : size.w < 600 ? 32 : 160)), h: Math.max(1, size.h - top - bottom) }
  const date = useMemo(() => new Intl.DateTimeFormat(tag, { dateStyle: phone ? 'medium' : 'full', timeZone: 'UTC' }), [tag, phone])
  const takenText = useMemo(() => new Intl.DateTimeFormat(tag, { dateStyle: 'full', timeStyle: 'medium', timeZone: 'UTC' }).format(Date.parse(photo.taken_at)), [tag, photo.taken_at])
  const when = date.format(Date.parse(photo.taken_at))

  const go = (side: Side) => {
    if (side && side !== 'pending') onGo(side)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault() // or the strip would scroll by itself too
      go(event.key === 'ArrowLeft' ? newer : older)
    } else if (event.key === 'Escape') {
      if (card) setCard(null)
      else if (info) setInfo(false)
      else onClose()
    } else if (event.key.toLowerCase() === 'i') setInfo((open) => !open)
    else if (event.key.toLowerCase() === 'f') {
      if (online) onFavorite()
    } else if (event.key === 'Delete' || event.key === 'Backspace') onTrash()
    else if (event.key === 'Tab') {
      if ((event.target as Element).closest('dialog')) return // a dialog on top keeps its own focus
      // Focus is moved by hand: it stays inside the viewer, also in a browser whose Tab skips buttons.
      event.preventDefault()
      const items = [...(root.current?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], [tabindex="0"]') ?? [])].filter((el) => el.tabIndex >= 0 && !el.closest('[inert]') && el.offsetParent !== null)
      const at = items.findIndex((el) => el === document.activeElement)
      const next = event.shiftKey ? (at < 0 ? items.length - 1 : at - 1) : at + 1
      items[(next + items.length) % items.length]?.focus()
    } else return
    event.stopPropagation()
  }

  const settle = (transform: string, easing: string, then?: () => void) => {
    const element = track.current
    if (!element) return
    const instant = reducedMotion()
    element.style.transition = instant ? 'none' : `transform ${TRAVEL_MS}ms ${easing}`
    element.style.transform = transform
    if (then) window.setTimeout(then, instant ? 0 : TRAVEL_MS)
  }

  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === 'mouse' || (event.target as Element).closest('button, a')) return
    gesture.current = { x: event.clientX, y: event.clientY, t: event.timeStamp, axis: null, dx: 0, dy: 0 }
    event.currentTarget.setPointerCapture(event.pointerId)
    if (track.current) track.current.style.transition = 'none'
  }

  const onPointerMove = (event: PointerEvent) => {
    const g = gesture.current
    if (!g) return
    g.dx = event.clientX - g.x
    g.dy = event.clientY - g.y
    if (!g.axis && Math.max(Math.abs(g.dx), Math.abs(g.dy)) > AXIS_SLOP) g.axis = Math.abs(g.dx) >= Math.abs(g.dy) ? 'x' : 'y'
    if (!track.current) return
    if (g.axis === 'x') {
      const blocked = (g.dx > 0 && !newer) || (g.dx < 0 && !older)
      track.current.style.transform = `translate3d(${blocked ? g.dx * EDGE_RESISTANCE : g.dx}px,0,0)`
    } else if (g.axis === 'y') {
      const progress = Math.min(1, Math.max(0, g.dy) / FADE_DRAG)
      track.current.style.transform = `translate3d(0,${g.dy}px,0) scale(${1 - 0.25 * progress})`
      if (backdrop.current) backdrop.current.style.opacity = String(1 - progress)
    }
  }

  const onPointerUp = (event: PointerEvent) => {
    const g = gesture.current
    gesture.current = null
    if (!g || !g.axis) return
    const width = stage.current?.clientWidth ?? 1
    if (g.axis === 'x') {
      const velocity = g.dx / Math.max(1, event.timeStamp - g.t)
      const target = g.dx < 0 ? older : newer
      const far = Math.abs(g.dx) > COMMIT_FRACTION * width || Math.abs(velocity) > COMMIT_VELOCITY
      if (far && target && target !== 'pending') settle(`translate3d(${g.dx < 0 ? -width : width}px,0,0)`, 'var(--ease)', () => go(target))
      else settle('translate3d(0,0,0)', 'var(--ease-spring)')
    } else if (g.dy > CLOSE_DRAG) onClose()
    else {
      settle('translate3d(0,0,0) scale(1)', 'var(--ease-spring)')
      if (backdrop.current) backdrop.current.style.opacity = '1'
    }
  }

  const failedHere = failed === photo.id
  const copyPlace = (button: HTMLElement, text: string) => void copy(button, text, { text: t('lb.place_copied') })
  const status = removed ? t('photos.removed') : failedHere ? t(online ? 'photos.fail' : 'photos.offline_full') : null
  const slides = [newer, photo, older]
  const menuItems: MenuItem[] = [
    { label: t(photo.hidden ? 'hid.unhide' : 'hid.hide'), icon: photo.hidden ? 'eye' : 'eyeOff', onSelect: onHide, disabled: !online },
    ...(onMakeCover ? [{ label: t('al.make_cover'), icon: 'image' as const, onSelect: onMakeCover, disabled: !online }] : []),
    ...(phone ? [{ label: t('photos.show_in_folder'), icon: 'folder' as const, onSelect: onShowInFolder }] : []),
  ]
  const where = photo.place ? placeParts(photo.place, photo.place_name, tag) : null
  const dims = photo.width && photo.height ? `${photo.width} × ${photo.height} · ${((photo.width * photo.height) / 1e6).toFixed(1)} MP` : null

  return (
    <div ref={root} className={['lightbox', info && 'info-open', strip && 'has-strip'].filter(Boolean).join(' ')} role="dialog" aria-modal="true" aria-label={photo.name} tabIndex={-1} onKeyDown={onKeyDown} {...backdropClose}>
      <div className="lb-layer">
        <div ref={backdrop} className="lb-bg" />
        <div
          ref={stage}
          className="lb-stage"
          style={{ right: info && !phone ? PANEL_W : 0 }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => (gesture.current = null)}
          // A tap on the photo above the phone's info sheet closes the sheet.
          onClick={info && phone ? () => setInfo(false) : undefined}
        >
          <div ref={track} className="lb-track">
            {slides.map((side, i) =>
              side && side !== 'pending' ? (
                <div key={side.id} className="lb-slide" style={{ top, bottom, transform: `translateX(${(i - 1) * 100}%)` }}>
                  <Slide photo={side} box={box} current={i === 1} onFail={setFailed} />
                </div>
              ) : null,
            )}
          </div>
        </div>

        <div className="lb-top">
          <button type="button" className="ibtn" aria-label={t('preview.close')} onClick={onClose}>
            <Icon name={phone ? 'chevL' : 'x'} size={22} />
          </button>
          <div className="meta" aria-live="polite">
            <div className="d">{when}</div>
            <div className="n trunc" title={photo.name}>
              {photo.name}
            </div>
            {index >= 0 && <span className="sr-only">{t('preview.n_of_m', { n: index + 1, m: slots.total })}</span>}
          </div>
          <button
            type="button"
            className="ibtn fv"
            aria-label={t(photo.favorite ? 'fav.remove' : 'fav.add')}
            title={t(photo.favorite ? 'fav.remove' : 'fav.add')}
            aria-pressed={photo.favorite}
            disabled={!online}
            onClick={onFavorite}
          >
            <Icon name="heart" size={22} />
          </button>
          <button type="button" className="ibtn" aria-label={t('al.add_to')} title={t('al.add_to')} disabled={!online} onClick={onAddToAlbum}>
            <Icon name="albums" size={22} />
          </button>
          <button type="button" className="ibtn info-btn" aria-label={t('photos.info')} title={t('photos.info')} aria-pressed={info} onClick={() => setInfo((open) => !open)}>
            <Icon name="info" size={22} />
          </button>
          <button type="button" className="ibtn lb-desk" aria-label={t('share.action')} title={t('share.action')} onClick={onShare}>
            <Icon name="share" size={22} />
          </button>
          <a className="ibtn lb-desk" href={downloadUrl(photo.id)} download={photo.name} aria-label={t('download.action')} title={t('download.action')}>
            <Icon name="download" size={22} />
          </a>
          <button type="button" className="ibtn lb-desk" aria-label={t('photos.show_in_folder')} title={t('photos.show_in_folder')} onClick={onShowInFolder}>
            <Icon name="folder" size={22} />
          </button>
          <button type="button" className="ibtn lb-desk danger" aria-label={t('photos.trash')} title={t('photos.trash')} onClick={onTrash}>
            <Icon name="trash" size={22} />
          </button>
          <button
            type="button"
            className="ibtn"
            aria-label={t('photos.more')}
            aria-haspopup="menu"
            onClick={(event) => {
              setMenu(event.currentTarget)
            }}
          >
            <Icon name="more" size={22} />
          </button>
        </div>

        {newer && (
          <button type="button" className="lb-arrow prev" aria-label={t('photos.prev')} disabled={newer === 'pending'} style={{ left: 16 }} onClick={() => go(newer)}>
            <Icon name="chevL" size={24} />
          </button>
        )}
        {older && (
          <button type="button" className="lb-arrow next" aria-label={t('photos.next')} disabled={older === 'pending'} style={{ right: info && !phone ? PANEL_W + 16 : 16 }} onClick={() => go(older)}>
            <Icon name="chevR" size={24} />
          </button>
        )}

        {strip && <Strip slots={slots} current={photo} size={short ? 44 : phone ? 48 : 56} online={online} inert={info && phone} onGo={onGo} onNeed={onNeed} />}

        <div className="lb-bottom" inert={info && phone}>
          <button type="button" aria-label={t('share.action')} onClick={onShare}>
            <Icon name="share" size={24} />
          </button>
          <a href={downloadUrl(photo.id)} download={photo.name} aria-label={t('download.action')}>
            <Icon name="download" size={24} />
          </a>
          <button type="button" aria-label={t('photos.info')} aria-pressed={info} onClick={() => setInfo((open) => !open)}>
            <Icon name="info" size={24} />
          </button>
          <button type="button" className="danger" aria-label={t('photos.trash')} onClick={onTrash}>
            <Icon name="trash" size={24} />
          </button>
        </div>

        {info && (
          <aside className="lb-info" aria-label={t('photos.info')}>
            <div className="grab" aria-hidden="true" />
            {phone && (
              <button type="button" className="ibtn lb-x" aria-label={t('preview.close')} autoFocus onClick={() => setInfo(false)}>
                <Icon name="x" size={20} />
              </button>
            )}
            <dl>
              <div>
                <dt>{t('photos.taken')}</dt>
                <dd>{takenText}</dd>
                <dd className="src">{t(SOURCE_TEXT[photo.taken_source])}</dd>
              </div>
              <div>
                <dt>{t('photos.name')}</dt>
                <dd>{photo.name}</dd>
              </div>
              <div>
                <dt>{t('photos.folder')}</dt>
                <dd>{photo.folder_path || t('nav.files')}</dd>
              </div>
              {dims && (
                <div>
                  <dt>{t('photos.dims')}</dt>
                  <dd className="num">{dims}</dd>
                </div>
              )}
              <div>
                <dt>{t('photos.size')}</dt>
                <dd className="num">{bytes(photo.size_bytes)}</dd>
              </div>
              {photo.gps && (
                <div className="mp-place">
                  <dt>{t('lb.place')}</dt>
                  <dd className="mp-nm">
                    <button type="button" className="mp-nmb" aria-haspopup="dialog" aria-expanded={card !== null} onClick={(event) => setCard({ keyboard: event.detail === 0 })}>
                      {where?.city ?? t('card.spot')}
                      {where?.country && <small>{where.country}</small>}
                    </button>
                    {where && (
                      <button type="button" className="ibtn mp-copy" aria-label={t('lb.copy_place')} title={t('lb.copy_place')} onClick={(event) => copyPlace(event.currentTarget, [where.city, where.country].filter(Boolean).join(', '))}>
                        <Icon name="copy" size={16} />
                      </button>
                    )}
                  </dd>
                  {maps.provider && onOpenInMap && (
                    <dd>
                      {maps.enabled ? (
                        <MiniMap provider={maps.provider} id={photo.id} gps={photo.gps} onOpen={onOpenInMap} />
                      ) : (
                        <div className="mp-mini off">
                          <Icon name="map" size={22} />
                          <button type="button" className="btn" onClick={onOpenInMap}>
                            {t('lb.show_on_map')}
                          </button>
                        </div>
                      )}
                    </dd>
                  )}
                  <dd className="mp-coords">
                    <span className="sr-only">{t('lb.coords')}</span>
                    <span className="num">{formatCoords(photo.gps.latitude, photo.gps.longitude, tag)}</span>
                    {maps.provider && maps.enabled && onOpenInMap && (
                      <button type="button" className="mp-link" onClick={onOpenInMap}>
                        {t('lb.open_map')}
                      </button>
                    )}
                  </dd>
                  <dd>
                    <Directions provider={maps.provider} wgs={{ lat: photo.gps.latitude, lng: photo.gps.longitude }} name={where?.city ?? t('card.spot')} />
                  </dd>
                </div>
              )}
            </dl>
          </aside>
        )}
        {info && card && photo.gps && <LightboxCard photo={photo} gps={photo.gps} provider={maps.provider} lookup={maps.enabled ? maps.provider : null} keyboard={card.keyboard} onJump={onJump} onOpenInMap={onOpenInMap} onClose={() => setCard(null)} />}

        {status && (
          <div className="lb-status" role="status">
            {status}
          </div>
        )}
      </div>
      {manual}
      {menu && <Menu anchor={menu} label={t('photos.more')} onClose={() => setMenu(null)} items={menuItems} />}
    </div>
  )
}
