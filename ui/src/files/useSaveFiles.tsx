import { useCallback, useEffect, useRef, useState } from 'react'
import { downloadSeparately, startFile, type SeparateFile } from '../api/download'
import { errorKey } from '../api/errors'
import { fetchFiles, pickFolder, planSave, saveToFolder, shareFiles, type FolderState } from '../api/saveMany'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import type { MessageKey } from '../i18n/messages/en'
import { useToast } from '../toast/useToast'
import { SeparatePanel } from './SeparatePanel'
import { useCoarse } from './useCoarse'

type Panel =
  | { kind: 'separate'; files: readonly SeparateFile[] }
  | { kind: 'preparing'; count: number }
  | { kind: 'ready'; files: File[] }
  | { kind: 'folder'; files: readonly SeparateFile[]; states: ReadonlyMap<string, FolderState> }

const FOLDER_STATE: Record<FolderState, MessageKey> = {
  waiting: 'download.folder.waiting',
  saving: 'download.folder.saving',
  done: 'download.folder.done',
  failed: 'download.folder.failed',
}

/**
 * Several files from one tap (R-113). A phone hands images and videos to the share sheet (iOS offers Save to Photos);
 * Chrome and Edge on a computer write them into a folder the person picks; everything else, and whatever the share
 * sheet cannot take, goes one download after another. Those are then listed, each with a button that starts it again
 * from a tap (a tap is always allowed), because the page cannot tell whether the browser let a download through.
 */
export function useSaveFiles() {
  const { t } = useI18n()
  const toast = useToast()
  const [panel, setPanel] = useState<Panel | null>(null)
  const abort = useRef<AbortController | null>(null)

  const separately = useCallback((files: readonly SeparateFile[]) => {
    setPanel({ kind: 'separate', files })
    void downloadSeparately(files)
  }, [])

  const close = useCallback(() => {
    abort.current?.abort()
    abort.current = null
    setPanel(null)
  }, [])

  useEffect(() => () => abort.current?.abort(), [])

  const start = useCallback(
    async (files: readonly SeparateFile[]) => {
      const plan = planSave(files)
      if (plan === 'separate') return separately(files)
      if (plan === 'folder') {
        // The picker needs the tap's user activation, so it opens before anything else.
        const directory = await pickFolder().catch(() => null)
        if (!directory) return
        const states = new Map<string, FolderState>(files.map((file) => [file.href, 'waiting']))
        setPanel({ kind: 'folder', files, states })
        return saveToFolder(directory, files, (file, state) => {
          states.set(file.href, state)
          setPanel((current) => (current?.kind === 'folder' && current.files === files ? { ...current, states: new Map(states) } : current))
        })
      }
      const controller = new AbortController()
      abort.current = controller
      setPanel({ kind: 'preparing', count: files.length })
      let ready: File[]
      try {
        ready = await fetchFiles(files, controller.signal)
      } catch {
        if (!controller.signal.aborted) separately(files)
        return
      }
      if (controller.signal.aborted) return
      abort.current = null
      try {
        // Straight away if the tap's activation survived the fetch; otherwise the Share button asks for a new tap.
        setPanel((await shareFiles(ready)) === 'needs-tap' ? { kind: 'ready', files: ready } : null)
      } catch {
        separately(files)
      }
    },
    [separately],
  )

  const share = (files: File[]) =>
    shareFiles(files).then(
      (result) => result !== 'needs-tap' && setPanel(null),
      (cause: unknown) => {
        setPanel(null)
        toast({ text: t(errorKey(cause)) })
      },
    )

  let view = null
  if (panel?.kind === 'separate') view = <SeparatePanel files={panel.files} onClose={close} />
  else if (panel) view = <SavePanel panel={panel} onClose={close} onShare={share} />
  return { start, panel: view }
}

function SavePanel({ panel, onClose, onShare }: { panel: Exclude<Panel, { kind: 'separate' }>; onClose: () => void; onShare: (files: File[]) => Promise<unknown> }) {
  const { t, tn } = useI18n()
  const coarse = useCoarse()
  if (panel.kind === 'preparing') {
    return (
      <Dialog title={tn('download.prep.title', panel.count)} onClose={onClose} sheet={coarse}>
        <div className="dialog-form">
          <p className="small" role="status">
            <Icon name="spinner" size={18} className="spin" /> {t('download.prep.hint')}
          </p>
          <div className="row-end">
            <button type="button" className="btn plain" onClick={onClose}>
              {t('files.cancel')}
            </button>
          </div>
        </div>
      </Dialog>
    )
  }
  if (panel.kind === 'ready') {
    return (
      <Dialog title={tn('download.ready.title', panel.files.length)} onClose={onClose} sheet={coarse}>
        <div className="dialog-form">
          <p className="small">{t('download.ready.hint')}</p>
          <div className="row-end">
            <button type="button" className="btn plain" onClick={onClose}>
              {t('files.cancel')}
            </button>
            <button type="button" className="btn primary" onClick={() => void onShare(panel.files)}>
              <Icon name="share" size={18} />
              {t('download.ready.share')}
            </button>
          </div>
        </div>
      </Dialog>
    )
  }
  return (
    <Dialog title={tn('download.folder.title', panel.files.length)} onClose={onClose} sheet={coarse}>
      <div className="dialog-form">
        <ul className="sep-list">
          {panel.files.map((file) => {
            const state = panel.states.get(file.href) ?? 'waiting'
            return (
              <li key={file.href}>
                <span className="sep-name">{file.name}</span>
                {state === 'failed' ? (
                  <button type="button" className="btn plain" aria-label={t('download.sep.again', { name: file.name })} onClick={() => startFile(file.href)}>
                    <Icon name="download" size={18} />
                    {t('download.action')}
                  </button>
                ) : (
                  <span className="small" role="status">
                    {t(FOLDER_STATE[state])}
                  </span>
                )}
              </li>
            )
          })}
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
