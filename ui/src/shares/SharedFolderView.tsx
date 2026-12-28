import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { ApiError } from '../api/client'
import { checkDownload, inFormat, startFile, type ArchiveFormat } from '../api/download'
import { errorKey } from '../api/errors'
import type { FileItem } from '../api/files'
import { Icon } from '../components/Icon'
import { LanguageSwitch } from '../components/LanguageSwitch'
import { LoadError, StateView } from '../components/StateView'
import { VirtualRows } from '../components/VirtualRows'
import { DownloadDialog } from '../files/Dialogs'
import { FileGlyph } from '../files/FileGlyph'
import { FolderIcon } from '../files/FolderIcon'
import { sortItems, splitName } from '../files/model'
import { formatDateOnly, INTL_TAGS } from '../i18n/locale'
import { useI18n } from '../i18n/useI18n'
import { galleryOf, mediaKind, withPreview } from '../preview/model'
import { Preview } from '../preview/Preview'
import { useToast } from '../toast/useToast'
import type { SharedSource } from './sources'
import { isGone, useSharedFolder } from './useSharedFolder'
import './shared-folder.css'

const PHONE = '(max-width: 699px)'
/** How long the main button says it is preparing: a second click must not ask for a second archive. */
const PREPARING_MS = 3000
/** A name longer than this is set smaller. */
const LONG_NAME = 48

const itemKey = (item: FileItem) => item.id

interface Props {
  source: SharedSource
  folderId: string | null
  /** The route of a folder; `null` is the shared folder itself. */
  pathTo: (folderId: string | null) => string
  /** Who shares it: the start of the line under the title. */
  who: string
  /** Present inside the app: the breadcrumb sits in the toolbar and starts there. Absent on the public page. */
  home?: { to: string; label: string }
  /** What replaces the page once the share is gone. Its `h1` takes the focus. */
  gone: ReactNode
  /** A change asks the folder again (an event said the shares changed). */
  revision?: number
  /** Called once, when the folder first shows. */
  onOpened?: () => void
}

/** A shared folder, read only (design/shared-folder-spec.md): for a public link and for Shared with You. */
export function SharedFolderView({ source, folderId, pathTo, who, home, gone, revision = 0, onOpened }: Props) {
  const { t, tn, locale, bytes } = useI18n()
  const toast = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const { state, reload } = useSharedFolder(source, folderId)
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE).matches)
  const key = folderId ?? ''
  const listing = state.status === 'ready' ? state.listing : null

  const items = useMemo(() => (listing ? sortItems(listing.items, { key: 'name', dir: 'asc' }, INTL_TAGS[locale]) : []), [listing, locale])

  // Names on the way down, known from the rows: a folder has its title before it is loaded.
  const [known] = useState(() => new Map<string, { id: string; name: string }[]>())
  const path = listing?.path ?? known.get(key) ?? []
  const name = path.at(-1)?.name
  const nested = folderId !== null && path.length !== 1

  useEffect(() => {
    const query = window.matchMedia(PHONE)
    const onChange = () => setPhone(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  /* ---- the preview lives in ?preview=, so Back closes it ---- */
  const previewId = params.get('preview')
  const previewItem = previewId ? items.find((item) => item.id === previewId) : undefined
  const previewKind = previewItem ? mediaKind(previewItem) : null
  const openId = previewKind ? previewId : null
  // Where each folder was left when one of its folders was opened, so that going back returns there.
  const [left] = useState(() => new Map<string, { top: number; opened: string }>())
  /** What takes the focus: the title of a folder just entered, the row gone back to, or the row whose preview closed. */
  const [arrival, setArrival] = useState<{ key: string; preview: string | null; row: { key: string } | null; heading: object | null }>({ key, preview: null, row: null, heading: null })
  if (arrival.key !== key) {
    const back = left.get(key)
    setArrival({ key, preview: openId, row: back ? { key: back.opened } : null, heading: back ? null : {} })
  } else if (arrival.preview !== openId) {
    setArrival({ ...arrival, preview: openId, row: openId ? arrival.row : { key: arrival.preview as string } })
  }

  const status = state.status
  const root = useRef<HTMLDivElement>(null)
  const headed = useRef<object | null>(null)
  const hadRows = useRef(false)
  useEffect(() => {
    if (status === 'ready') hadRows.current = true
    // Gone while browsing: the message takes the focus. Not when the page arrives like that.
    const gonePage = status === 'gone' || status === 'folder_gone'
    const entered = arrival.heading !== null && headed.current !== arrival.heading && name !== undefined
    if (!entered && !(gonePage && hadRows.current)) return
    const heading = root.current?.querySelector<HTMLElement>('h1')
    if (!heading) return
    headed.current = arrival.heading
    heading.focus({ preventScroll: true })
  }, [status, arrival.heading, name])

  const opened = useRef(false)
  useEffect(() => {
    if (status !== 'ready' || opened.current) return
    opened.current = true
    onOpened?.()
  }, [status, onOpened])

  const title = status === 'gone' ? null : name
  useEffect(() => {
    if (!title) return
    const before = document.title
    document.title = `${title} – ${t('app.name')}`
    return () => {
      document.title = before
    }
  }, [title, t])

  const revised = useRef(revision)
  useEffect(() => {
    if (revised.current === revision) return
    revised.current = revision
    void reload()
  }, [revision, reload])

  // Files added later appear when the person comes back to the tab.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void reload()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [reload])

  const [busy, setBusy] = useState(false)
  const [preparing, setPreparing] = useState<string | null>(null)
  /** A folder leaves as an archive: what to do once its format is picked. */
  const [asking, setAsking] = useState<((format: ArchiveFormat) => void) | null>(null)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  /** Rows whose download was just asked for: a double click must not ask twice. */
  const asked = useRef(new Set<string>())

  /** The file or item is not there: find out whether the whole share is gone, and say so only when it is not. */
  const itemGone = useCallback(async () => {
    const answer = await reload()
    if (answer === 'ready') toast({ text: t('sf.item_gone') })
  }, [reload, toast, t])

  const refused = useCallback(
    (error: unknown) => {
      if (error instanceof ApiError && error.code === 'ARCHIVE_BUSY') setBusy(true)
      else if (error instanceof ApiError && error.status === 400) toast({ text: t('sf.count.none') })
      else if (isGone(error)) void itemGone()
      else toast({ text: t(errorKey(error)) })
    },
    [itemGone, toast, t],
  )

  /** Starts the download only when the box says it would accept it. */
  const start = useCallback(
    async (id: string, format?: ArchiveFormat) => {
      setBusy(false)
      const href = format ? inFormat(source.download(id), format) : source.download(id)
      try {
        await checkDownload(href)
      } catch (error) {
        refused(error)
        return false
      }
      startFile(href)
      return true
    },
    [source, refused],
  )

  const download = async (item: FileItem, format?: ArchiveFormat) => {
    if (asked.current.has(item.id)) return
    asked.current.add(item.id)
    if (await start(item.id, format)) {
      toast({ text: format ? t('download.started', { format: t(format === 'zip' ? 'download.zip' : 'download.targz') }) : t('preview.downloading', { name: item.name }) })
      window.setTimeout(() => asked.current.delete(item.id), PREPARING_MS)
    } else asked.current.delete(item.id)
  }

  const downloadAll = async (id: string, format: ArchiveFormat) => {
    setPreparing(key)
    const since = Date.now()
    if (!(await start(id, format))) return setPreparing(null)
    timer.current = window.setTimeout(() => {
      setPreparing(null)
      toast({ text: t('download.started', { format: t(format === 'zip' ? 'download.zip' : 'download.targz') }) })
    }, Math.max(0, PREPARING_MS - (Date.now() - since)))
  }

  /* ---- closing the preview ---- */
  const closePreview = useCallback(() => {
    if ((location.state as { preview?: boolean } | null)?.preview) void navigate(-1)
    else setParams((prev) => withPreview(prev, null), { replace: true })
  }, [location.state, navigate, setParams])

  // A file that went away since the list was read must not open as a broken picture.
  const close = useRef(closePreview)
  useEffect(() => {
    close.current = closePreview
  })
  useEffect(() => {
    if (!openId) return
    let current = true
    checkDownload(source.download(openId)).catch((error: unknown) => {
      if (!current || !isGone(error)) return
      close.current()
      void itemGone()
    })
    return () => {
      current = false
    }
  }, [openId, source, itemGone])

  /** The download buttons inside the preview are plain links: ask first, like every download here. */
  const onPreviewClick = (event: MouseEvent) => {
    const link = event.target instanceof Element ? event.target.closest('a[download]') : null
    if (!previewItem || link?.getAttribute('href') !== source.download(previewItem.id)) return
    event.preventDefault()
    void start(previewItem.id)
  }

  const open = (item: FileItem) => {
    if (mediaKind(item)) setParams((prev) => withPreview(prev, item.id), { state: { preview: true } })
    else void download(item)
  }

  const enter = (item: FileItem, from: Element) => {
    left.set(key, { top: from.closest('.scroller')?.scrollTop ?? 0, opened: item.id })
    left.delete(item.id)
    known.set(item.id, [...path, { id: item.id, name: item.name }])
  }

  if (state.status === 'gone') return <div ref={root}>{gone}</div>

  const crumbs = path.map((crumb, i) => ({ ...crumb, to: pathTo(i === 0 ? null : crumb.id) }))
  if (home) crumbs.unshift({ id: 'home', name: home.label, to: home.to })
  const parent = crumbs.at(-2)
  const breadcrumb = parent && (
    <nav className="sf-crumbs" aria-label={t('files.breadcrumb')}>
      <Link className="sf-back" to={parent.to} aria-label={t('sf.back_to', { name: parent.name })}>
        <Icon name="chevL" size={22} />
        <span>{parent.name}</span>
      </Link>
      {crumbs.slice(0, -1).map((crumb) => (
        <span key={crumb.id} className="sf-crumb">
          <Link to={crumb.to} title={crumb.name}>
            {crumb.name}
          </Link>
          <Icon name="chevR" size={14} />
        </span>
      ))}
      <span className="sf-cur" aria-current="page">
        {crumbs.at(-1)?.name}
      </span>
    </nav>
  )

  const size = (n: number) => bytes(n).replace(/ /g, '\u00a0')
  const count = listing && (listing.file_count === 0 ? t('sf.count.none') : `${tn('sf.count', listing.file_count, { n: listing.file_count.toLocaleString(INTL_TAGS[locale]) })} · ${size(listing.total_bytes)}`)
  const label = t(nested ? 'sf.download_this' : 'sf.download_all')
  const isPreparing = preparing === key
  const current = listing?.path.at(-1)

  const hero = (
    <header className="sf-col sf-hero">
      <FolderIcon color={null} size={phone ? 56 : 76} />
      <div className="sf-title">
        {name === undefined ? (
          <div className="sk sf-title-sk" />
        ) : (
          <h1 tabIndex={-1} className={name.length > LONG_NAME ? 'long' : undefined}>
            {name}
          </h1>
        )}
        <p className="num">{count ? `${who} · ${count}` : who}</p>
      </div>
      <button
        type="button"
        className="btn primary lg"
        disabled={!listing || listing.file_count === 0 || isPreparing}
        aria-label={listing && current && !isPreparing ? `${label}, ${current.name}, ${size(listing.total_bytes)}` : undefined}
        onClick={() => current && setAsking(() => (format: ArchiveFormat) => void downloadAll(current.id, format))}
      >
        <Icon name={isPreparing ? 'spinner' : 'download'} size={20} className={isPreparing ? 'spin' : undefined} />
        {isPreparing ? t('sf.preparing') : label}
      </button>
    </header>
  )

  let card: ReactNode = null
  if (state.status === 'loading') {
    card = (
      <div className="sf-col">
        <div className={known.has(key) ? 'sf-card sf-loading late' : 'sf-card sf-loading'} role="status" aria-label={t('loading')}>
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="sf-skrow">
              <span className="sk" />
              <span className="sk" />
            </div>
          ))}
        </div>
      </div>
    )
  } else if (state.status === 'error') {
    card = (
      <div className="sf-col">
        <div className="sf-card">
          <LoadError error={state.error} onRetry={() => void reload()} />
        </div>
      </div>
    )
  } else if (listing && items.length === 0) {
    card = (
      <div className="sf-col">
        <div className="sf-card">
          <StateView icon="folder" title={t('sf.empty.title')} text={t('sf.empty.text')} />
        </div>
      </div>
    )
  } else if (listing) {
    card = (
      <div className="sf-col sf-columns" aria-hidden="true">
        <div>
          <span>{t('files.col.name')}</span>
          <span>{t('files.col.modified')}</span>
          <span>{t('files.col.size')}</span>
        </div>
      </div>
    )
  }

  const renderRow = (item: FileItem) => {
    const folder = item.file_type === 'folder'
    const { base, ext } = splitName(item)
    const date = formatDateOnly(locale, item.updated_at)
    const itemSize = folder ? '' : size(item.size_bytes)
    const words = (
      <>
        {!folder && !mediaKind(item) && <span className="sr-only">{`${t('shared.download')}: `}</span>}
        <span className="sf-base">{base}</span>
        <span className="sf-ext">{ext}</span>
      </>
    )
    return (
      <div className="sf-row">
        <span className="sf-glyph" aria-hidden="true">
          <FileGlyph item={item} size={32} />
        </span>
        <span className="sf-text">
          {folder ? (
            <Link className="sf-name" data-focus="" title={item.name} to={pathTo(item.id)} onClick={(event) => enter(item, event.currentTarget)}>
              {words}
            </Link>
          ) : (
            <button type="button" className="sf-name" data-focus="" title={item.name} onClick={() => open(item)}>
              {words}
            </button>
          )}
          <span className="sf-phone-meta num">{itemSize ? `${date} · ${itemSize}` : date}</span>
        </span>
        <span className="sf-date num">{date}</span>
        <span className="sf-size num">{itemSize}</span>
        <button type="button" className="ibtn" aria-label={folder ? t('sf.download_folder_label', { name: item.name }) : `${t('shared.download')}: ${item.name}`} onClick={() => (folder ? setAsking(() => (format: ArchiveFormat) => void download(item, format)) : void download(item))}>
          <Icon name="download" size={20} />
        </button>
      </div>
    )
  }

  return (
    <div ref={root} className={[home ? 'sf' : 'sf public', items.length > 0 ? 'has-rows' : ''].join(' ').trim()}>
      {home ? (
        <div className="bar">{breadcrumb}</div>
      ) : (
        <div className="sf-top">
          <div className="sf-brand">
            <span className="logo" aria-hidden="true">
              <Icon name="cloud" size={18} />
            </span>
            <span className="sf-product">{t('app.name')}</span>
            <LanguageSwitch className="sf-lang" />
          </div>
          {breadcrumb && <div className="sf-col">{breadcrumb}</div>}
        </div>
      )}
      {busy && (
        <div className="sf-col">
          <div className="notice sf-notice" role="alert">
            <Icon name="clock" size={18} />
            <span>{t('error.ARCHIVE_BUSY')}</span>
            <button type="button" className="ibtn" aria-label={t('preview.close')} onClick={() => setBusy(false)}>
              <Icon name="x" size={18} />
            </button>
          </div>
        </div>
      )}
      {state.status === 'folder_gone' ? (
        <div className="sf-body">
          <StateView heading icon="folder" tone="gray" title={t('sf.folder_gone.title')} text={t('sf.folder_gone.text')}>
            <Link className="btn primary" to={pathTo(null)}>
              {t('sf.folder_gone.back', { name: state.rootName })}
            </Link>
          </StateView>
        </div>
      ) : (
        <VirtualRows
          key={key}
          items={items}
          rowHeight={phone ? 64 : 56}
          itemKey={itemKey}
          label={t('files.items')}
          initialTop={left.get(key)?.top}
          focusRow={arrival.row}
          header={
            <>
              {hero}
              {card}
            </>
          }
          render={renderRow}
        />
      )}
      {asking && <DownloadDialog count={1} onDownload={async (format) => asking(format)} onClose={() => setAsking(null)} />}
      {previewItem && previewKind && (
        <div onClickCapture={onPreviewClick}>
          <Preview
            item={previewItem}
            kind={previewKind}
            gallery={galleryOf(items, previewItem)}
            onGo={(id) => setParams((prev) => withPreview(prev, id), { replace: true, state: { preview: true } })}
            onClose={closePreview}
            source={source}
          />
        </div>
      )}
    </div>
  )
}
