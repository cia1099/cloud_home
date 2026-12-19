import { useState } from 'react'
import { startFile, type SeparateFile } from '../api/download'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import { useCoarse } from './useCoarse'

/** The files of one tap, each with a button that starts it again. */
export function SeparatePanel({ files, onClose }: { files: readonly SeparateFile[]; onClose: () => void }) {
  const { t, tn } = useI18n()
  const coarse = useCoarse()
  const [again, setAgain] = useState<ReadonlySet<string>>(new Set())
  return (
    <Dialog title={tn('download.sep.title', files.length)} onClose={onClose} sheet={coarse}>
      <div className="dialog-form">
        <p className="small">{t('download.sep.hint')}</p>
        <ul className="sep-list">
          {files.map((file) => (
            <li key={file.href}>
              <span className="sep-name">{file.name}</span>
              <button
                type="button"
                className="btn plain"
                aria-label={t('download.sep.again', { name: file.name })}
                onClick={() => {
                  startFile(file.href)
                  setAgain(new Set([...again, file.href]))
                }}
              >
                <Icon name={again.has(file.href) ? 'check' : 'download'} size={18} />
                {t('download.action')}
              </button>
            </li>
          ))}
        </ul>
        <div className="row-end">
          <button type="button" className="btn primary" onClick={onClose}>
            {t('download.sep.done')}
          </button>
        </div>
      </div>
    </Dialog>
  )
}
