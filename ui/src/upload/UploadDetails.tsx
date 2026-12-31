import { useState } from 'react'
import { Dialog } from '../components/Dialog'
import { Facts } from '../components/Facts'
import { Icon } from '../components/Icon'
import { VirtualRows } from '../components/VirtualRows'
import { formatNumber } from '../i18n/locale'
import { useI18n } from '../i18n/useI18n'
import { canRetry, fileLine, type Line } from './model'
import { useUploadStore } from './useUpload'

/** From this many lines on, a list renders only what is in view. */
const VIRTUAL_FROM = 200
const LINE_HEIGHT = 70

const pathOf = ({ folder, name }: Line) => (folder ? `${folder}/${name}` : name)

/** A line of a long list: a row of fixed height, so the name stands on its own line and is never what gets cut off. */
const FixedEntry = ({ line }: { line: Line }) => (
  <div title={pathOf(line)}>
    <span className="one">{line.name}</span>
    {line.folder && <span className="one sub-line">{line.folder}</span>}
    {line.note && <span className="one sub-line">{line.note}</span>}
  </div>
)

/** A disclosure in a list of facts: a title, a count and the files. */
export function Group({ title, lines, why, open = false }: { title: string; lines: Line[]; why?: string; open?: boolean }) {
  const { locale } = useI18n()
  return (
    <details open={open}>
      <summary>
        <span>{title}</span>
        <span className="num">{formatNumber(locale, lines.length)}</span>
        <Icon name="chevD" size={16} />
      </summary>
      {why && <p className="why">{why}</p>}
      {lines.length >= VIRTUAL_FROM ? (
        <div className="names virtual-names">
          <VirtualRows items={lines} rowHeight={LINE_HEIGHT} itemKey={(line) => String(lines.indexOf(line))} label={title} focusable render={(line) => <FixedEntry line={line} />} />
        </div>
      ) : (
        <ul className="names" tabIndex={0} aria-label={title}>
          {lines.map((line, i) => (
            <li key={i}>
              {pathOf(line)}
              {line.note && <span className="sub-line">{line.note}</span>}
            </li>
          ))}
        </ul>
      )}
    </details>
  )
}

/** The buttons under an upload's or an import's report: another try where one can help, and Done with the focus. */
export function ReportButtons({ onRetry, onClose }: { onRetry: (() => void) | null; onClose: () => void }) {
  const { t } = useI18n()
  return (
    <div className="row-end">
      {onRetry && (
        <button
          type="button"
          className="btn plain"
          onClick={() => {
            onRetry()
            onClose()
          }}
        >
          {t('upload.retry_failed')}
        </button>
      )}
      {/* `autofocus` is what the dialog looks for: Return closes it, not the first group or link. */}
      <button ref={(el) => el?.setAttribute('autofocus', '')} type="button" className="btn primary" onClick={onClose}>
        {t('share.done')}
      </button>
    </div>
  )
}

/** What did not go as dropped: failed, too large, and stored under a new name. */
export function UploadDetails({ id, onClose }: { id: string; onClose: () => void }) {
  const { t, bytes } = useI18n()
  const store = useUploadStore()
  const [details] = useState(() => store.details(id))
  const groups = [
    { title: t('upload.details.failed'), lines: details.failed.map((f) => fileLine(f.path, t(f.error ?? 'error.UNKNOWN'))) },
    { title: t('upload.details.large', { limit: bytes(details.limit) }), lines: details.large.map((f) => fileLine(f.path, bytes(f.size))) },
    { title: t('upload.details.renamed'), why: t('upload.details.renamed_why'), lines: details.renamed.map((f) => fileLine(f.path, t('upload.saved_as', { name: f.savedAs }))) },
  ].filter((group) => group.lines.length > 0)
  return (
    <Dialog title={t('upload.details.title')} onClose={onClose}>
      <div className="body">
        <Facts>
          {groups.map((group, i) => (
            <Group key={group.title} {...group} open={i === 0} />
          ))}
        </Facts>
      </div>
      <ReportButtons onRetry={details.failed.some((f) => canRetry(f.error)) ? () => store.again(id, 'failed') : null} onClose={onClose} />
    </Dialog>
  )
}
