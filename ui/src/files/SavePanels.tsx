import type { SeparateFile } from '../api/download'
import type { FailReason, FileProgress, PrepareProgress } from '../api/saveMany'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import type { MessageKey } from '../i18n/messages/en'
import { useCoarse } from './useCoarse'

const REASON: Record<FailReason, MessageKey> = { conn: 'download.reason.conn', disk: 'download.reason.disk' }

function Cancel({ onClick }: { onClick: () => void }) {
  const { t } = useI18n()
  return (
    <button type="button" className="btn plain" onClick={onClick}>
      {t('files.cancel')}
    </button>
  )
}

/** Phone, step 1: fetching the files for the share sheet, with what is done so far. */
export function PreparingSheet({ count, progress, onCancel }: { count: number; progress: PrepareProgress; onCancel: () => void }) {
  const { t, tn, bytes } = useI18n()
  const coarse = useCoarse()
  const known = progress.total > 0
  const ratio = known ? progress.loaded / progress.total : progress.items / count
  const line = known
    ? t('download.prep.progress', { a: progress.items, n: count, s: bytes(progress.loaded), t: bytes(progress.total) })
    : t('download.prep.count', { a: progress.items, n: count })
  return (
    <Dialog title={tn('download.prep.title', count)} onClose={onCancel} sheet={coarse}>
      <div className="dialog-form">
        <div className="progress" role="progressbar" aria-label={line} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(ratio * 100)}>
          <i style={{ width: `${Math.round(ratio * 100)}%` }} />
        </div>
        <p className="small" role="status">
          {line}
        </p>
        <p className="small">{t('download.prep.hint')}</p>
        <div className="row-end">
          <Cancel onClick={onCancel} />
        </div>
      </div>
    </Dialog>
  )
}

/** Phone, step 2: the share sheet needs one more tap. */
export function ReadySheet({ count, onShare, onCancel }: { count: number; onShare: () => void; onCancel: () => void }) {
  const { t, tn } = useI18n()
  const coarse = useCoarse()
  return (
    <Dialog title={tn('download.ready.title', count)} onClose={onCancel} sheet={coarse}>
      <div className="dialog-form">
        <p className="small">{t('download.ready.hint')}</p>
        <div className="row-end save-actions">
          <Cancel onClick={onCancel} />
          {/* Focus goes to Share: it is the one thing to do. */}
          <button type="button" className="btn primary save-share" autoFocus onClick={onShare}>
            <Icon name="share" size={18} />
            {t('download.ready.share')}
          </button>
        </div>
      </div>
    </Dialog>
  )
}

/** Desktop Chrome and Edge: before the folder picker, which needs the tap on its own button. */
export function PickDialog({ count, onChoose, onZip, onCancel }: { count: number; onChoose: () => void; onZip?: () => void; onCancel: () => void }) {
  const { t, tn } = useI18n()
  return (
    <Dialog title={tn('download.pick.title', count)} onClose={onCancel}>
      <div className="dialog-form">
        <p className="small">{t('download.pick.hint')}</p>
        <div className="row-end">
          {onZip && (
            <button type="button" className="btn text save-zip" onClick={onZip}>
              {t('download.zip.instead')}
            </button>
          )}
          <Cancel onClick={onCancel} />
          <button type="button" className="btn primary" autoFocus onClick={onChoose}>
            {t('download.pick.go')}
          </button>
        </div>
      </div>
    </Dialog>
  )
}

/** The files going into the chosen folder: running, done, or some failed with a Retry each. */
export function FolderPanel({
  folder,
  files,
  progress,
  running,
  onCancel,
  onRetry,
  onDone,
}: {
  folder: string
  files: readonly SeparateFile[]
  progress: ReadonlyMap<string, FileProgress>
  running: boolean
  onCancel: () => void
  onRetry: (files: readonly SeparateFile[]) => void
  onDone: () => void
}) {
  const { t, tn, bytes } = useI18n()
  const stateOf = (file: SeparateFile): FileProgress => progress.get(file.href) ?? { state: 'waiting', loaded: 0 }
  const failed = files.filter((file) => stateOf(file).state === 'failed')
  const saved = files.filter((file) => stateOf(file).state === 'done').length
  let title = t('download.folder.title', { folder })
  if (!running) title = failed.length > 0 ? tn('download.folder.fail_t', failed.length) : tn('download.folder.done_t', files.length, { folder })

  return (
    <Dialog title={title} onClose={running ? onCancel : onDone}>
      <div className="dialog-form">
        {!running && failed.length > 0 && <p className="small">{t('download.folder.fail_x', { saved, folder })}</p>}
        {running && (
          <div className="save-total">
            <div className="progress" role="progressbar" aria-label={t('download.folder.count', { a: saved, n: files.length })} aria-valuemin={0} aria-valuemax={files.length} aria-valuenow={saved}>
              <i style={{ width: `${(saved / files.length) * 100}%` }} />
            </div>
            <p className="small" role="status">
              {t('download.folder.count', { a: saved, n: files.length })}
            </p>
          </div>
        )}
        <ul className="sep-list save-list">
          {files.map((file) => {
            const row = stateOf(file)
            const percent = file.size ? Math.min(100, Math.round((row.loaded / file.size) * 100)) : 0
            return (
              <li key={file.href} className={`save-row ${row.state}`}>
                <Icon name="file" size={20} />
                <span className="save-main">
                  <span className="sep-name">{file.name}</span>
                  <span className="small save-sub">
                    {row.state === 'waiting' && (
                      <>
                        <Icon name="clock" size={14} />
                        <span className="sr-only">{t('download.folder.waiting')} </span>
                        {file.size !== undefined && bytes(file.size)}
                      </>
                    )}
                    {row.state === 'saving' && (
                      <>
                        <span className="progress save-bar" role="progressbar" aria-label={file.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
                          <i style={{ width: `${percent}%` }} />
                        </span>
                        {file.size ? `${percent}%` : t('download.folder.saving')}
                      </>
                    )}
                    {row.state === 'done' && (
                      <>
                        <Icon name="check" size={14} />
                        <span className="sr-only">{t('download.folder.done')} </span>
                        {file.size !== undefined && bytes(file.size)}
                      </>
                    )}
                    {row.state === 'failed' && (
                      <>
                        <Icon name="alert" size={14} />
                        <span className="sr-only">{t('download.folder.failed')}: </span>
                        {t(REASON[row.reason ?? 'conn'])}
                      </>
                    )}
                  </span>
                </span>
                {row.state === 'failed' && !running && (
                  <button type="button" className="btn tint" aria-label={`${t('download.retry')}: ${file.name}`} onClick={() => onRetry([file])}>
                    {t('download.retry')}
                  </button>
                )}
              </li>
            )
          })}
        </ul>
        {running && <p className="small">{t('download.folder.keep')}</p>}
        <div className="row-end">
          {running ? (
            <Cancel onClick={onCancel} />
          ) : (
            <>
              <button type="button" className={failed.length > 0 ? 'btn plain' : 'btn primary'} autoFocus={failed.length === 0} onClick={onDone}>
                {t('download.sep.done')}
              </button>
              {failed.length > 0 && (
                <button type="button" className="btn primary" onClick={() => onRetry(failed)}>
                  {t('download.retry_all')}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </Dialog>
  )
}
