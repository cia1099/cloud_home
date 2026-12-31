import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { errorKey } from '../api/errors'
import { getFile, type FileItem } from '../api/files'
import { listReceived, listShares, markSeen, receivedDownloadUrl, revokeShare, type ReceivedShare, type Share } from '../api/shares'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Icon } from '../components/Icon'
import { useRowSelection } from '../components/rowSelection'
import { ListSkeleton, LoadError, StateView } from '../components/StateView'
import { VirtualRows } from '../components/VirtualRows'
import { useCopy } from '../copy/useCopy'
import { useNow } from '../data/useNow'
import { useRemote } from '../data/useRemote'
import { checkDownload, inFormat, startFile, type ArchiveFormat } from '../api/download'
import { DownloadDialog } from '../files/Dialogs'
import { FileGlyph } from '../files/FileGlyph'
import { useSaveFiles } from '../files/useSaveFiles'
import { SelectionAction, SelectionBar } from '../files/Toolbar'
import { useI18n } from '../i18n/useI18n'
import { useBreakpoint } from '../photos/useBreakpoint'
import { mediaKind } from '../preview/model'
import { Preview } from '../preview/Preview'
import { checkPicked, type Refused } from '../shares/checkPicked'
import { expiresSoon, isExpired, shareUrl } from '../shares/model'
import { receivedSource } from '../shares/sources'
import { isGone } from '../shares/useSharedFolder'
import { useStreamEvent } from '../sse/useEventStream'
import { useToast } from '../toast/useToast'
import { usePageTitle } from '../shell/usePageTitle'

const ROW_HEIGHT = 76
const NO_OWN: OwnShare[] = []
const NO_RECEIVED: ReceivedShare[] = []
const NONE_REFUSED: Refused[] = []

const ownKey = (entry: OwnShare) => entry.share.id
const receivedKey = (item: ReceivedShare) => item.id
const folderPath = (item: ReceivedShare) => `/shared/with/${encodeURIComponent(item.id)}`

interface OwnShare {
  share: Share
  file: FileItem
}

/** `GET /shares` has no file names, so each share's file is fetched; shares whose file is gone are left out. */
async function loadOwn(signal: AbortSignal): Promise<OwnShare[]> {
  const shares = await listShares(signal)
  const files = await Promise.all(shares.map((share) => getFile(share.file_id, signal).catch((cause: unknown) => {
    if (cause instanceof DOMException) throw cause
    return null
  })))
  return shares.flatMap((share, i) => {
    const file = files[i]
    return file ? [{ share, file }] : []
  })
}

function ExpiryChip({ expiresAt }: { expiresAt: string | null }) {
  const { t, date, shortDate } = useI18n()
  const now = useNow()
  // A phone has room for the day only.
  const phone = useBreakpoint() === 'phone'
  if (expiresAt === null) return <span className="chip">{t('shared.never_expires')}</span>
  if (isExpired(expiresAt, now)) return <span className="chip err"><Icon name="clock" size={13} />{t('shared.expired')}</span>
  return <span className={expiresSoon(expiresAt, now) ? 'chip warn' : 'chip'}>{t('shared.expires_on', { date: phone ? shortDate(expiresAt) : date(expiresAt) })}</span>
}

function OwnRow({ entry, onStop }: { entry: OwnShare; onStop: (entry: OwnShare) => void }) {
  const { t, tn } = useI18n()
  const { copy: copyWith, manual } = useCopy()
  const { share, file } = entry
  const expired = isExpired(share.expires_at, useNow())
  const names = share.recipients.map((p) => p.display_name).join(', ')
  const copy = (button: HTMLElement) => {
    if (share.token !== null) void copyWith(button, shareUrl(window.location.origin, share.token), { text: t('share.link_copied') })
  }
  return (
    <>
      <span className="rico"><FileGlyph item={file} size={40} /></span>
      <span className="rtext">
        <span className="rname"><span className="rlabel">{file.name}</span></span>
        <span className="rmeta own">
          <ExpiryChip expiresAt={share.expires_at} />
          <span className="small ofacts">
            {share.token !== null && <span>{tn('shared.opened', share.access_count)}</span>}
            {names !== '' && <span className="rclip">{t('shared.with_names', { names })}</span>}
          </span>
        </span>
      </span>
      <span className="racts">
        {share.token !== null && (
          <button type="button" className="btn plain" disabled={expired} aria-label={`${t('share.copy_link')}: ${file.name}`} onClick={(event) => copy(event.currentTarget)}>
            <Icon name="link" size={18} />
            <span className="btn-label">{t('share.copy_link')}</span>
          </button>
        )}
        <button type="button" className="btn plain danger-text" aria-label={`${t('shared.stop')}: ${file.name}`} onClick={() => onStop(entry)}>
          <Icon name="x" size={18} />
          <span className="btn-label">{t('shared.stop')}</span>
        </button>
      </span>
      {manual}
    </>
  )
}

/** The shared file as the preview sees it (the share, not a folder listing, is where it was found). */
const asFileItem = (share: ReceivedShare): FileItem => ({
  id: share.file_id,
  name: share.name,
  file_type: share.file_type,
  size_bytes: share.size_bytes,
  mime_type: share.mime_type,
  color: share.color,
  parent_id: null,
  created_at: share.created_at,
  updated_at: share.created_at,
})

function ReceivedRow({ item, onOpen, onDownload }: { item: ReceivedShare; onOpen: (item: ReceivedShare) => void; onDownload: (item: ReceivedShare) => void }) {
  const { t, tn, bytes, date, shortDate } = useI18n()
  const phone = useBreakpoint() === 'phone'
  const unseen = item.seen_at === null
  const now = useNow()
  const size = item.file_type === 'folder' ? tn('shared.folder_items', item.child_count ?? 0) : bytes(item.size_bytes)
  return (
    <>
      <span className="rico"><FileGlyph item={{ id: item.file_id, name: item.name, file_type: item.file_type, mime_type: item.mime_type, color: item.color }} size={40} /></span>
      <span className="rtext">
        <span className="rname">
          {item.file_type === 'folder' ? (
            <Link className="linkish" to={folderPath(item)}>
              {item.name}
            </Link>
          ) : mediaKind(asFileItem(item)) ? (
            <button type="button" className="linkish" onClick={() => onOpen(item)}>
              {item.name}
            </button>
          ) : (
            <span className="rlabel">{item.name}</span>
          )}
          {unseen && (
            <>
              <span className="dot" aria-hidden="true" />
              <span className="sr-only">{t('shared.new')}</span>
            </>
          )}
        </span>
        <span className="rmeta">
          <span className="small rfacts">
            <span className="rfrom">{t('shared.from', { name: item.owner.display_name })}</span>
            <span className="rwhen" title={date(item.created_at)}>{t('shared.on', { date: phone ? shortDate(item.created_at) : date(item.created_at) })}</span>
            <span className="rsize">{size}</span>
          </span>
          {expiresSoon(item.expires_at, now) && item.expires_at && <ExpiryChip expiresAt={item.expires_at} />}
        </span>
      </span>
      <span className="racts">
        <button
          type="button"
          className="btn plain"
          aria-label={item.file_type === 'folder' ? t('sf.download_folder_label', { name: item.name }) : `${t('shared.download')}: ${item.name}`}
          onClick={() => onDownload(item)}
        >
          <Icon name="download" size={18} />
          <span className="btn-label">{t('shared.download')}</span>
        </button>
      </span>
    </>
  )
}

/** Shared by You (links and people you shared with) and Shared with You (`?tab=with`). */
export function SharedPage() {
  const { t } = useI18n()
  usePageTitle(t('shared.title'))
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'with' ? 'with' : 'by'
  const own = useRemote(loadOwn)
  const received = useRemote(listReceived)
  const [stopping, setStopping] = useState<OwnShare[] | null>(null)
  const [previewing, setPreviewing] = useState<ReceivedShare | null>(null)

  const reloadOwn = own.reload
  const reloadReceived = received.reload
  useStreamEvent('files', reloadOwn)
  useStreamEvent('share.received', reloadReceived)
  useStreamEvent('share.revoked', reloadReceived)

  const previewSource = useMemo(() => (previewing ? receivedSource(previewing.id) : null), [previewing])
  const previewKind = previewing ? mediaKind(asFileItem(previewing)) : null
  const unseen = received.state.status === 'ready' && received.state.data.some((item) => item.seen_at === null)
  /** What the last download of several left out, shown until dismissed. */
  const [refused, setRefused] = useState(NONE_REFUSED)
  const choose = useCallback(
    (next: 'by' | 'with') => {
      setRefused(NONE_REFUSED)
      setParams(next === 'with' ? { tab: 'with' } : {}, { replace: true })
    },
    [setParams],
  )

  const active = tab === 'with' ? received : own
  const ownRows = own.state.status === 'ready' ? own.state.data : NO_OWN
  const receivedRows = received.state.status === 'ready' ? received.state.data : NO_RECEIVED
  const order = useMemo(() => (tab === 'with' ? receivedRows.map(receivedKey) : ownRows.map(ownKey)), [tab, ownRows, receivedRows])
  /** Folders leave as archives: whether several items are picked, and what to do once the format is. */
  const [asking, setAsking] = useState<{ each: boolean; run: (format: ArchiveFormat) => void } | null>(null)
  const selection = useRowSelection(order, !previewing && !stopping && !asking)
  const pickedOwn = tab === 'by' ? ownRows.filter((entry) => selection.selected.has(ownKey(entry))) : NO_OWN
  const pickedReceived = tab === 'with' ? receivedRows.filter((item) => selection.selected.has(item.id)) : NO_RECEIVED
  const picked = pickedOwn.length + pickedReceived.length
  const navigate = useNavigate()
  const seen = (item: ReceivedShare) => {
    if (item.seen_at === null) void markSeen(item.id).catch(() => undefined).finally(reloadReceived)
  }
  /** One item: it starts only when the box says it would accept it. */
  const startOne = (item: ReceivedShare, href: string) => {
    seen(item)
    void checkDownload(href).then(
      () => startFile(href),
      (error: unknown) => {
        if (!isGone(error)) return toast({ text: t(errorKey(error)) })
        // 400: a folder with no files in it. Anything else: the share has changed since the list was read.
        toast({ text: t(error.status === 400 ? 'sf.count.none' : 'error.GONE') })
        reloadReceived()
      },
    )
  }
  const download = (item: ReceivedShare) => {
    const href = receivedDownloadUrl(item.id, item.file_id)
    if (item.file_type === 'folder') setAsking({ each: false, run: (format) => startOne(item, inFormat(href, format)) })
    else startOne(item, href)
  }
  const open = (item: ReceivedShare) => {
    if (item.file_type === 'folder') return void navigate(folderPath(item))
    if (!mediaKind(asFileItem(item))) return download(item)
    seen(item)
    setPreviewing(item)
  }

  const saver = useSaveFiles()
  const checking = useRef(false)
  /** Each folder an archive of its own in `format`, next to the files. */
  const saveAll = (items: readonly ReceivedShare[], format: ArchiveFormat) => {
    items.forEach(seen)
    void saver.start(
      items.map((item) => {
        const href = receivedDownloadUrl(item.id, item.file_id)
        if (item.file_type !== 'folder') return { name: item.name, href, mime: item.mime_type, size: item.size_bytes }
        return { name: `${item.name}.${format}`, href: inFormat(href, format), mime: format === 'zip' ? 'application/zip' : 'application/gzip' }
      }),
    )
  }
  /**
   * One starts at once. Several are all asked about first; those the box accepts are saved as the device allows: share
   * sheet, a folder, or one by one. None of those needs the tap that the asking used up: the sheet and the folder picker
   * have a button of their own. With folders among them, their format is picked once.
   */
  const downloadPicked = async () => {
    setRefused(NONE_REFUSED)
    if (pickedReceived.length === 1) return download(pickedReceived[0])
    if (checking.current) return
    checking.current = true
    try {
      const { passed, refused } = await checkPicked(pickedReceived)
      setRefused(refused)
      if (refused.some(({ reason }) => reason === 'gone')) reloadReceived()
      if (passed.length === 0) return
      // Without folders the format names nothing.
      if (!passed.some((item) => item.file_type === 'folder')) saveAll(passed, 'zip')
      else setAsking({ each: true, run: (format) => saveAll(passed, format) })
    } catch (error) {
      toast({ text: t(errorKey(error)) })
    } finally {
      checking.current = false
    }
  }
  /** What stands where the rows would be. */
  let instead: ReactNode
  if (active.state.status === 'loading') instead = <ListSkeleton />
  else if (active.state.status === 'error') instead = <LoadError error={active.state.error} onRetry={active.reload} />
  else if (tab === 'by') instead = <StateView icon="share" tone="gray" title={t('shared.by.empty.title')} text={t('shared.by.empty.text')} />
  else instead = <StateView icon="users" tone="gray" title={t('shared.with.empty.title')} text={t('shared.with.empty.text')} />

  /** The large title and the tabs: they scroll with the list, under the bar. */
  const head = (
    <div className="phead">
      <h1 className="h1">{t('shared.title')}</h1>
      <div className="seg" role="tablist" aria-label={t('shared.tabs')}>
        <button type="button" role="tab" id="tab-by" aria-selected={tab === 'by'} aria-controls="shared-panel" onClick={() => choose('by')}>
          {t('shared.tab.by')}
        </button>
        <button type="button" role="tab" id="tab-with" aria-selected={tab === 'with'} aria-controls="shared-panel" onClick={() => choose('with')}>
          {t('shared.tab.with')}
          {unseen && (
            <>
              <span className="dot" aria-hidden="true" />
              <span className="sr-only">{t('shared.new')}</span>
            </>
          )}
        </button>
      </div>
    </div>
  )
  const list = { rowHeight: ROW_HEIGHT, selection, header: head, instead, body: { id: 'shared-panel', role: 'tabpanel', 'aria-labelledby': `tab-${tab}` } }

  return (
    <div className="lpage">
      <div className={picked > 0 ? 'bar sel' : 'bar'}>
        {picked > 0 ? (
          <SelectionBar count={picked} group={selection.all ? t(tab === 'with' ? 'shared.tab.with' : 'shared.tab.by') : undefined} quiet={selection.dragging} onClear={selection.clear}>
            {tab === 'with' ? (
              <SelectionAction icon="download" label={t('shared.download')} onClick={() => void downloadPicked()} />
            ) : (
              <SelectionAction icon="x" label={t('shared.stop')} danger onClick={() => setStopping(pickedOwn)} />
            )}
          </SelectionBar>
        ) : (
          <span className="bar-title" aria-hidden="true">{t('shared.title')}</span>
        )}
      </div>
      {tab === 'with' && refused.length > 0 && (
        <div className="notice skipped" role="alert">
          <Icon name="alert" size={18} />
          <div>
            <p>{t('shared.skipped')}</p>
            <ul>
              {refused.map(({ item, reason }) => (
                <li key={item.id}>{t('shared.skipped_item', { name: item.name, reason: t(reason === 'empty' ? 'sf.count.none' : 'sf.ended.title') })}</li>
              ))}
            </ul>
          </div>
          <button type="button" className="ibtn" aria-label={t('preview.close')} onClick={() => setRefused(NONE_REFUSED)}>
            <Icon name="x" size={18} />
          </button>
        </div>
      )}
      {tab === 'by' ? (
        <VirtualRows {...list} items={ownRows} itemKey={ownKey} label={t('shared.tab.by')} render={(entry) => <OwnRow entry={entry} onStop={(entry) => setStopping([entry])} />} />
      ) : (
        <VirtualRows {...list} items={receivedRows} itemKey={receivedKey} label={t('shared.tab.with')} onOpen={open} render={(item) => <ReceivedRow item={item} onOpen={open} onDownload={download} />} />
      )}
      {previewing && previewKind && previewSource && (
        <Preview
          item={asFileItem(previewing)}
          kind={previewKind}
          gallery={[asFileItem(previewing)]}
          onGo={() => undefined}
          onClose={() => setPreviewing(null)}
          source={previewSource}
        />
      )}
      {saver.panel}
      {asking && <DownloadDialog count={1} each={asking.each} onDownload={async (format) => asking.run(format)} onClose={() => setAsking(null)} />}
      {stopping && (
        <ConfirmDialog
          title={stopping.length === 1 ? t('shared.stop.title', { name: stopping[0].file.name }) : t('shared.stop_many.title', { n: stopping.length })}
          text={t(stopping.length > 1 ? 'shared.stop_many.text' : stopping[0].share.token === null ? 'shared.stop.text_people' : 'shared.stop.text')}
          confirmLabel={t('shared.stop')}
          onClose={() => setStopping(null)}
          onConfirm={() =>
            Promise.all(stopping.map((entry) => revokeShare(entry.share.id)))
              .then(() => toast({ text: t('shared.stopped') }), (cause: unknown) => toast({ text: t(errorKey(cause)) }))
              .finally(reloadOwn)
          }
        />
      )}
    </div>
  )
}
