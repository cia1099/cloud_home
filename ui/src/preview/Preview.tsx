import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type TouchEvent } from 'react'
import type { FileItem } from '../api/files'
import { Icon } from '../components/Icon'
import { FileGlyph } from '../files/FileGlyph'
import { useI18n } from '../i18n/useI18n'
import { Player } from '../player/Player'
import { useSession } from '../session/useSession'
import { useBackdropClose } from '../components/useBackdropClose'
import { LazyMarkdownDocument } from './markdown/LazyMarkdownDocument'
import { folderResolver } from './markdown/resolve'
import { LazyPdfViewer } from './LazyPdfViewer'
import { neighbor, ownSource, stripWindow, swipeDelta, type MediaKind, type MediaSource } from './model'

const STRIP_RADIUS = 12
/** The board of a video before its size is known. */
const DEFAULT_RATIO = 16 / 9

interface Props {
  item: FileItem
  kind: MediaKind
  /** The files of the same kind in display order (a single entry when opened alone). */
  gallery: readonly FileItem[]
  onGo: (id: string) => void
  onClose: () => void
  /** Absent for files that are not the user's to share. */
  onShare?: () => void
  /** Present for Markdown files the user owns: it switches editing on and is called with the file after each save. */
  onSaved?: (item: FileItem) => void
  source?: MediaSource
}

/** Full-stage dark preview of an image gallery, an audio file or a video (design/app-spec.md section 5). */
export function Preview({ item, kind, gallery, onGo, onClose, onShare, onSaved, source = ownSource }: Props) {
  const { t, bytes } = useI18n()
  const { session } = useSession()
  const [autoStart, setAutoStart] = useState(false)
  const download = source.download(item.id)
  const media = useMemo(() => source.media(item.id), [source, item.id])
  const dialog = useRef<HTMLDialogElement>(null)
  const [unsaved, setUnsaved] = useState(false)
  const [askClose, setAskClose] = useState(false)
  const strip = useRef<HTMLDivElement>(null)
  // The shape of the video, once known: the board takes it (a wide video fills the board edge to edge).
  const [aspect, setAspect] = useState<{ id: string; ratio: number } | null>(null)
  const resolveImage = useMemo(() => (source === ownSource ? folderResolver(item.parent_id) : undefined), [source, item.parent_id])
  const touchStart = useRef<{ x: number; y: number } | null>(null)
  const ids = gallery.map((g) => g.id)
  const index = ids.indexOf(item.id)
  const prevId = neighbor(ids, item.id, -1)
  const nextId = neighbor(ids, item.id, 1)

  // A layout effect, so that the strip below has its width before the first frame.
  useLayoutEffect(() => {
    const element = dialog.current
    if (!element) return
    element.showModal()
    return () => element.close()
  }, [])

  // The strip shows the open picture in the middle: from the first frame, and again when its width changes (the board takes the picture's shape).
  useLayoutEffect(() => {
    const row = strip.current
    if (!row) return
    const centre = () => {
      const open = row.querySelector<HTMLElement>('[aria-current="true"]')
      if (open) row.scrollLeft = open.offsetLeft - (row.clientWidth - open.offsetWidth) / 2
    }
    centre()
    const observer = new ResizeObserver(centre)
    observer.observe(row)
    return () => observer.disconnect()
  }, [item.id, gallery.length])

  // Warm the cache for the neighbours so stepping is instant.
  useEffect(() => {
    for (const id of [prevId, nextId]) if (id && kind === 'image') new Image().src = source.raw(id)
  }, [prevId, nextId, kind, source])

  const go = (id: string | null) => id && onGo(id)
  const requestClose = () => (unsaved ? setAskClose(true) : onClose())
  const backdrop = useBackdropClose(requestClose)

  const onKeyDown = (event: KeyboardEvent) => {
    if (kind !== 'image' || event.altKey || event.ctrlKey || event.metaKey) return
    if (event.key === 'ArrowLeft') go(prevId)
    else if (event.key === 'ArrowRight') go(nextId)
  }

  const onTouchEnd = (event: TouchEvent) => {
    const start = touchStart.current
    touchStart.current = null
    const end = event.changedTouches[0]
    if (!start || !end) return
    const delta = swipeDelta(end.clientX - start.x, end.clientY - start.y)
    if (delta) go(neighbor(ids, item.id, delta))
  }

  const span = stripWindow(gallery.length, index, STRIP_RADIUS)
  const subtitle = kind === 'image' && gallery.length > 1 ? t('preview.n_of_m', { n: index + 1, m: gallery.length }) : bytes(item.size_bytes)

  return (
    <dialog
      ref={dialog}
      className="pv"
      aria-label={t('preview.label', { name: item.name })}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return // a dialog inside (the unsaved-changes alert) has its own Esc
        event.preventDefault()
        requestClose()
      }}
      onKeyDown={onKeyDown}
      {...backdrop}
    >
      <div
        className="pv-layer"
        data-fit={kind === 'video' ? 'video' : kind === 'pdf' ? 'pdf' : undefined}
        style={kind === 'video' ? ({ '--ar': aspect?.id === item.id ? aspect.ratio : DEFAULT_RATIO } as CSSProperties) : undefined}
      >
        <div className="pv-top">
          <button type="button" className="ibtn" aria-label={t('preview.close')} onClick={requestClose}>
            <Icon name="x" size={20} />
          </button>
          <div className="t">
            <span className="trunc">{item.name}</span>
            <small className="num" aria-live="polite">
              {subtitle}
            </small>
          </div>
          {onShare && (
            <button type="button" className="ibtn" aria-label={t('share.action')} onClick={onShare}>
              <Icon name="share" size={20} />
            </button>
          )}
          <a className="ibtn" href={download} download={item.name} aria-label={t('preview.download')}>
            <Icon name="download" size={20} />
          </a>
        </div>

        <MediaStage
          key={item.id}
          item={item}
          source={source}
          variant={kind === 'pdf' ? 'is-pdf' : kind === 'markdown' ? 'is-md' : 'is-player'}
          player={
            kind === 'image' ? null : kind === 'pdf' ? (
              <LazyPdfViewer src={source.raw(item.id)} name={item.name} download={download} />
            ) : kind === 'markdown' ? (
              <LazyMarkdownDocument
                id={item.id}
                name={item.name}
                sizeBytes={item.size_bytes}
                src={source.raw(item.id)}
                download={download}
                resolveImage={resolveImage}
                onSaved={onSaved}
                onDirtyChange={setUnsaved}
                closing={askClose}
                onClose={onClose}
                onKeep={() => setAskClose(false)}
              />
            ) : (
              <Player
                kind={kind}
                name={item.name}
                mime={item.mime_type}
                sizeBytes={item.size_bytes}
                src={source.raw(item.id)}
                downloadHref={download}
                userId={session.phase === 'authed' ? session.user.id : 'public'}
                fileId={item.id}
                media={media}
                previous={neighborOf(gallery, ids, item.id, -1)}
                next={neighborOf(gallery, ids, item.id, 1)}
                onGo={(id, play) => {
                  setAutoStart(play)
                  onGo(id)
                }}
                autoStart={autoStart}
                embed={false}
                onAspect={(ratio) => setAspect({ id: item.id, ratio })}
                onPip={onClose}
              />
            )
          }
          onTouchStart={(event) => {
            const touch = event.touches[0]
            touchStart.current = event.touches.length === 1 && touch ? { x: touch.clientX, y: touch.clientY } : null
          }}
          onTouchEnd={onTouchEnd}
        >
          {kind === 'image' && prevId && (
            <button type="button" className="ibtn pv-nav p" aria-label={t('preview.prev')} onClick={() => go(prevId)}>
              <Icon name="chevL" size={24} />
            </button>
          )}
          {kind === 'image' && nextId && (
            <button type="button" className="ibtn pv-nav n" aria-label={t('preview.next')} onClick={() => go(nextId)}>
              <Icon name="chevR" size={24} />
            </button>
          )}
        </MediaStage>

        {kind === 'image' && gallery.length > 1 && (
          <div ref={strip} className="pv-strip" role="list" aria-label={t('preview.strip')}>
            {gallery.slice(span.from, span.to).map((g) => (
              <div key={g.id} role="listitem">
                <button
                  type="button"
                  aria-current={g.id === item.id}
                  aria-label={g.name}
                  onClick={() => go(g.id)}
                >
                  <StripPicture item={g} src={source.thumbnail(g.id)} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </dialog>
  )
}

/** One small picture of the strip; the file's glyph when the box cannot give it (too busy, unreadable). */
function StripPicture({ item, src }: { item: FileItem; src: string }) {
  const [failed, setFailed] = useState(false)
  return failed ? <FileGlyph item={item} size={40} /> : <img className="art" src={src} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setFailed(true)} />
}

/** The previous or next file of the same kind, wrapping nowhere: a player stops at the ends of the folder. */
function neighborOf(gallery: readonly FileItem[], ids: readonly string[], id: string, delta: 1 | -1): { id: string; name: string } | null {
  const at = ids.indexOf(id) + delta
  const found = gallery[at]
  return found ? { id: found.id, name: found.name } : null
}

/** The stage: the player for audio and video, otherwise a still image with its own load-failure state. */
function MediaStage({ item, source, player, variant, children, onTouchStart, onTouchEnd }: { item: FileItem; source: MediaSource; player: ReactNode; variant: string; children: ReactNode; onTouchStart: (event: TouchEvent) => void; onTouchEnd: (event: TouchEvent) => void }) {
  const { t } = useI18n()
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const download = source.download(item.id)

  if (player) return <div className={`pv-stage ${variant}`}>{player}</div>

  const media = failed ? (
    <div className="state pv-state">
      <span className="big gray" aria-hidden="true">
        <Icon name="image" size={44} />
      </span>
      <h2>{t('preview.error.title')}</h2>
      <p>{t('preview.error.text')}</p>
      <a className="btn primary" href={download} download={item.name}>
        <Icon name="download" size={16} />
        {t('preview.download')}
      </a>
    </div>
  ) : (
    <div className={loaded ? 'pv-img' : 'pv-img loading'}>
      <img src={source.raw(item.id)} alt={item.name} draggable={false} onLoad={() => setLoaded(true)} onError={() => setFailed(true)} />
    </div>
  )

  return (
    <div className={loaded && !failed ? 'pv-stage is-image' : 'pv-stage'} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      {media}
      {children}
    </div>
  )
}
