import { useState } from 'react'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icon'
import { VirtualRows } from '../components/VirtualRows'
import { formatNumber } from '../i18n/locale'
import { useI18n } from '../i18n/useI18n'
import { useUploadStore } from './useUpload'

/** From this many lines on, a list renders only what is in view. */
const VIRTUAL_FROM = 200
const LINE_HEIGHT = 64

interface Line {
  path: string
  note: string
}

const Entry = ({ line }: { line: Line }) => (
  <>
    <span className="path">{line.path}</span>
    <span className="sub-line">{line.note}</span>
  </>
)

function Group({ title, lines, why, open }: { title: string; lines: Line[]; why?: string; open: boolean }) {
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
          <VirtualRows items={lines} rowHeight={LINE_HEIGHT} itemKey={(line) => line.path} label={title} render={(line) => <div><Entry line={line} /></div>} />
        </div>
      ) : (
        <ul className="names" tabIndex={0} aria-label={title}>
          {lines.map((line) => (
            <li key={line.path}>
              <Entry line={line} />
            </li>
          ))}
        </ul>
      )}
    </details>
  )
}

/** What did not go as dropped: failed, too large, and stored under a new name. */
export function UploadDetails({ id, onClose }: { id: string; onClose: () => void }) {
  const { t, bytes } = useI18n()
  const store = useUploadStore()
  const [details] = useState(() => store.details(id))
  const groups = [
    { title: t('upload.details.failed'), lines: details.failed.map((f) => ({ path: f.path, note: t(f.error ?? 'error.UNKNOWN') })) },
    { title: t('upload.details.large', { limit: bytes(details.limit) }), lines: details.large.map((f) => ({ path: f.path, note: bytes(f.size) })) },
    { title: t('upload.details.renamed'), why: t('upload.details.renamed_why'), lines: details.renamed.map((f) => ({ path: f.path, note: t('upload.saved_as', { name: f.savedAs }) })) },
  ].filter((group) => group.lines.length > 0)
  return (
    <Dialog title={t('upload.details.title')} onClose={onClose}>
      <div className="body">
        <div className="facts">
          {groups.map((group, i) => (
            <Group key={group.title} {...group} open={i === 0} />
          ))}
        </div>
      </div>
      <div className="row-end">
        {details.failed.length > 0 && (
          <button
            type="button"
            className="btn plain"
            onClick={() => {
              store.again(id, 'failed')
              onClose()
            }}
          >
            {t('upload.retry_failed')}
          </button>
        )}
        <button type="button" className="btn primary" onClick={onClose}>
          {t('share.done')}
        </button>
      </div>
    </Dialog>
  )
}
