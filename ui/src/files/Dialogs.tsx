import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { ArchiveFormat, ArchiveWatch } from '../api/download'
import { listFolder, type FileItem } from '../api/files'
import { errorKey } from '../api/errors'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import { FolderIcon } from './FolderIcon'
import { folderColorOf } from './folderColor'

function ErrorLine({ message }: { message: string | null }) {
  return message ? (
    <p className="hint err" role="alert">
      <Icon name="alert" size={14} />
      {message}
    </p>
  ) : null
}

interface Level {
  id: string | null
  name: string
}

/** Folder picker for Move: the keyboard, touch and screen-reader way to what dragging does. Folders being moved are not listed, so an item can never be moved into itself. */
export function MoveDialog({
  moving,
  onMove,
  onClose,
}: {
  moving: readonly FileItem[]
  onMove: (target: { id: string | null; name: string }) => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const [path, setPath] = useState<Level[]>([{ id: null, name: t('nav.files') }])
  const [folders, setFolders] = useState<{ key: string; items?: FileItem[]; error?: unknown }>({ key: '' })
  const [tick, setTick] = useState(0)

  const here = path[path.length - 1]
  const key = here.id ?? 'root'
  const movingIds = new Set(moving.map((item) => item.id))
  const alreadyHere = moving.every((item) => item.parent_id === here.id)

  useEffect(() => {
    const controller = new AbortController()
    listFolder(here.id, controller.signal).then(
      (items) => setFolders({ key, items: items.filter((item) => item.file_type === 'folder') }),
      (cause: unknown) => {
        if (!(cause instanceof DOMException)) setFolders({ key, error: cause })
      },
    )
    return () => controller.abort()
  }, [here.id, key, tick])

  const loaded = folders.key === key
  const submit = () => {
    onMove(here)
    onClose()
  }

  return (
    <Dialog title={moving.length === 1 ? t('files.move.title_one', { name: moving[0].name }) : t('files.move.title_n', { n: moving.length })} onClose={onClose}>
      <div className="picker-head">
        <button
          type="button"
          className="ibtn"
          aria-label={t('files.back')}
          disabled={path.length === 1}
          onClick={() => setPath((p) => p.slice(0, -1))}
        >
          <Icon name="chevL" size={20} />
        </button>
        <strong>{here.name}</strong>
      </div>
      <div className="picker" aria-busy={!loaded}>
        {!loaded && <p className="small pad-s">{t('loading')}</p>}
        {loaded && folders.error !== undefined && (
          <div className="pad-s">
            <p className="hint err">{t(errorKey(folders.error))}</p>
            <button type="button" className="btn text" onClick={() => setTick((n) => n + 1)}>
              {t('retry')}
            </button>
          </div>
        )}
        {loaded && folders.items?.filter((item) => !movingIds.has(item.id)).length === 0 && <p className="small pad-s">{t('files.move.empty')}</p>}
        {loaded &&
          folders.items
            ?.filter((item) => !movingIds.has(item.id))
            .map((item) => (
              <button key={item.id} type="button" className="picker-row" onClick={() => setPath((p) => [...p, { id: item.id, name: item.name }])}>
                <FolderIcon color={folderColorOf(item.color)} size={26} />
                <span className="picker-name">{item.name}</span>
                <Icon name="chevR" size={16} />
              </button>
            ))}
      </div>
      <div className="row-end">
        <button type="button" className="btn plain" onClick={onClose}>
          {t('files.cancel')}
        </button>
        <button type="button" className="btn primary" disabled={alreadyHere} onClick={submit}>
          {t('files.move.here')}
        </button>
      </div>
    </Dialog>
  )
}

/** Folders and multiple items leave as an archive; the person picks ZIP (default) or tar.gz. `each`: several items are picked and every folder among them is an archive of its own. Closing the dialog while it works, or taking it off the page, stops the download. */
export function DownloadDialog({ count, each = false, onDownload, onClose }: { count: number; each?: boolean; onDownload: (format: ArchiveFormat, watch: ArchiveWatch) => Promise<void>; onClose: () => void }) {
  const { t, tn, bytes } = useI18n()
  const [format, setFormat] = useState<ArchiveFormat>('zip')
  const [busy, setBusy] = useState(false)
  const [loaded, setLoaded] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const running = useRef<AbortController | null>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)
  const downloadButton = useRef<HTMLButtonElement>(null)

  // Gone for any reason, also with the selection it was opened from: nothing may be saved later.
  useEffect(() => () => running.current?.abort(), [])
  // The button is enabled again only after the render that shows the error.
  useEffect(() => {
    if (error) downloadButton.current?.focus()
  }, [error])

  const cancel = () => {
    running.current?.abort()
    onClose()
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    // Before the button that was pressed is disabled and drops the focus.
    cancelButton.current?.focus()
    setBusy(true)
    setLoaded(0)
    setError(null)
    const controller = new AbortController()
    running.current = controller
    try {
      await onDownload(format, { signal: controller.signal, onProgress: setLoaded })
      if (controller.signal.aborted) return
      // Accepted: a file piped to disk goes on after the dialog is gone.
      running.current = null
      onClose()
    } catch (cause) {
      if (controller.signal.aborted) return
      // Dismissing the browser's save dialog is not a failure.
      if (cause instanceof DOMException && cause.name === 'AbortError') onClose()
      else {
        setError(t(errorKey(cause)))
        setBusy(false)
      }
    }
  }

  return (
    <Dialog title={t('download.title')} onClose={cancel}>
      <form onSubmit={(event) => void submit(event)} className="dialog-form">
        <p className="small">{each ? t('sf.each_own') : tn('download.summary', count)}</p>
        <fieldset className="choice" disabled={busy}>
          <legend className="label">{t('download.format')}</legend>
          {(['zip', 'tar.gz'] as const).map((value) => (
            <label key={value}>
              <input type="radio" name="download-format" checked={format === value} onChange={() => setFormat(value)} />
              <span>
                {t(value === 'zip' ? 'download.zip' : 'download.targz')}
                <span className="small"> {t(value === 'zip' ? 'download.zip.hint' : 'download.targz.hint')}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {/* One line: the amount takes the place of the state. Only the state is announced, the amount changes all the time. */}
        <p className={loaded > 0 ? 'sr-only' : 'small work'} role="status">
          {busy ? t('sf.preparing') : ''}
        </p>
        {busy && loaded > 0 && <p className="small">{t('download.received', { size: bytes(loaded) })}</p>}
        <ErrorLine message={error} />
        <div className="row-end">
          <button ref={cancelButton} type="button" className="btn plain" onClick={cancel}>
            {t('files.cancel')}
          </button>
          <button ref={downloadButton} type="submit" className="btn primary" disabled={busy}>
            <Icon name={busy ? 'spinner' : 'download'} size={18} className={busy ? 'spin' : undefined} />
            {t('download.action')}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
