import { useCallback, useEffect, useRef, useState } from 'react'
import { downloadSeparately, type SeparateFile } from '../api/download'
import { errorKey } from '../api/errors'
import { fetchFiles, pickFolder, planSave, saveToFolder, shareFiles, type DirectoryHandle, type FileProgress, type PrepareProgress } from '../api/saveMany'
import { useI18n } from '../i18n/useI18n'
import { useToast } from '../toast/useToast'
import { FolderPanel, PickDialog, PreparingSheet, ReadySheet } from './SavePanels'
import { SeparatePanel } from './SeparatePanel'

type Panel =
  | { kind: 'separate'; files: readonly SeparateFile[] }
  | { kind: 'preparing'; count: number; progress: PrepareProgress }
  | { kind: 'ready'; files: File[] }
  | { kind: 'pick'; files: readonly SeparateFile[]; onZip?: () => Promise<void> }
  | { kind: 'folder'; files: readonly SeparateFile[]; directory: DirectoryHandle; progress: ReadonlyMap<string, FileProgress>; running: boolean }

/**
 * Several files from one tap (R-113). A phone hands images and videos to the share sheet (iOS offers Save to Photos);
 * Chrome and Edge on a computer write them into a folder the person picks; everything else goes one download after
 * another. The folder dialog offers a ZIP instead when the caller can make one (`onZip`). Those are then listed, each with a button that starts
 * it again from a tap (a tap is always allowed), because the page cannot tell whether the browser let a download through.
 */
export function useSaveFiles() {
  const { t, tn } = useI18n()
  const toast = useToast()
  const [panel, setPanel] = useState<Panel | null>(null)
  const abort = useRef<AbortController | null>(null)
  /** What each file of the folder panel has reached; kept across retries so the saved ones stay saved. */
  const results = useRef(new Map<string, FileProgress>())

  const close = useCallback(() => {
    abort.current?.abort()
    abort.current = null
    setPanel(null)
  }, [])

  useEffect(() => () => abort.current?.abort(), [])

  const zip = useCallback(
    (onZip: () => Promise<void>) => {
      toast({ text: t('download.started', { format: 'ZIP' }) })
      // No dialog stands over this one to say what went wrong. Dismissing the save picker is not a failure.
      onZip().catch((cause: unknown) => {
        if (!(cause instanceof DOMException && cause.name === 'AbortError')) toast({ text: t(errorKey(cause)) })
      })
    },
    [t, toast],
  )

  /** Saves `files` (all of the panel, or the ones to retry) into `directory`. */
  const writeInto = useCallback((all: readonly SeparateFile[], files: readonly SeparateFile[], directory: DirectoryHandle) => {
    const controller = new AbortController()
    abort.current = controller
    const progress = results.current
    if (files === all) progress.clear()
    for (const file of all) if (!progress.has(file.href) || files.includes(file)) progress.set(file.href, { state: 'waiting', loaded: 0 })
    const show = (running: boolean) => setPanel({ kind: 'folder', files: all, directory, progress: new Map(progress), running })
    show(true)
    let last = 0
    return saveToFolder(
      directory,
      files,
      (file, next) => {
        progress.set(file.href, next)
        // Byte counts arrive per chunk: repaint a few times a second, every state change at once.
        const now = performance.now()
        if (next.state === 'saving' && next.loaded > 0 && now - last < 150) return
        last = now
        if (!controller.signal.aborted) show(true)
      },
      controller.signal,
    ).then(() => {
      if (controller.signal.aborted) return
      abort.current = null
      show(false)
    })
  }, [])

  const start = useCallback(
    async (files: readonly SeparateFile[], onZip?: () => Promise<void>) => {
      const plan = planSave(files)
      if (plan === 'separate') {
        setPanel({ kind: 'separate', files })
        return downloadSeparately(files)
      }
      if (plan === 'folder') return setPanel({ kind: 'pick', files, onZip })
      const controller = new AbortController()
      abort.current = controller
      setPanel({ kind: 'preparing', count: files.length, progress: { items: 0, loaded: 0, total: 0 } })
      let ready: File[]
      try {
        ready = await fetchFiles(files, controller.signal, (progress) => {
          if (!controller.signal.aborted) setPanel({ kind: 'preparing', count: files.length, progress })
        })
      } catch {
        if (controller.signal.aborted) return
        setPanel({ kind: 'separate', files })
        void downloadSeparately(files)
        return
      }
      if (controller.signal.aborted) return
      abort.current = null
      try {
        // Straight away if the tap's activation survived the fetch; otherwise the Share button asks for a new tap.
        const result = await shareFiles(ready)
        if (result === 'needs-tap') setPanel({ kind: 'ready', files: ready })
        else {
          setPanel(null)
          if (result === 'shared') toast({ text: tn('download.shared', ready.length) })
        }
      } catch {
        setPanel({ kind: 'separate', files })
        void downloadSeparately(files)
      }
    },
    [tn, toast],
  )

  const share = (files: File[]) =>
    shareFiles(files).then(
      (result) => {
        if (result === 'shared') {
          setPanel(null)
          toast({ text: tn('download.shared', files.length) })
        }
      },
      (cause: unknown) => {
        setPanel(null)
        toast({ text: t(errorKey(cause)) })
      },
    )

  const choose = async (files: readonly SeparateFile[]) => {
    // The picker needs the tap's user activation, so nothing is awaited before it.
    const directory = await pickFolder().catch(() => null)
    if (directory) void writeInto(files, files, directory)
  }

  let view = null
  if (panel?.kind === 'separate') view = <SeparatePanel files={panel.files} onClose={close} />
  else if (panel?.kind === 'preparing') view = <PreparingSheet count={panel.count} progress={panel.progress} onCancel={close} />
  else if (panel?.kind === 'ready') view = <ReadySheet count={panel.files.length} onShare={() => void share(panel.files)} onCancel={close} />
  else if (panel?.kind === 'pick') {
    const { files, onZip } = panel
    view = (
      <PickDialog
        count={files.length}
        onChoose={() => void choose(files)}
        onZip={
          onZip &&
          (() => {
            setPanel(null)
            zip(onZip)
          })
        }
        onCancel={close}
      />
    )
  } else if (panel?.kind === 'folder') {
    const { files, directory } = panel
    view = (
      <FolderPanel
        folder={directory.name}
        files={files}
        progress={panel.progress}
        running={panel.running}
        onCancel={close}
        onRetry={(retry) => void writeInto(files, retry, directory)}
        onDone={close}
      />
    )
  }
  return { start, panel: view }
}
