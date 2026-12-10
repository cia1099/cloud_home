import { useCallback, useEffect, useRef } from 'react'
import { moveFile, type FileItem } from '../api/files'
import { errorKey } from '../api/errors'
import { useI18n } from '../i18n/useI18n'
import { useToast } from '../toast/useToast'
import { moveAll, type DragSession } from './dnd'
import { setDropHandler, type DropTarget } from './dragSession'

/** How long Cmd/Ctrl+Z still undoes the last move. */
const UNDO_WINDOW_MS = 30_000

interface Callbacks {
  /** The items leave (`true`) or return (`false`) to the view while a move is under way. */
  hide: (ids: readonly string[], hidden: boolean) => void
  /** Refresh the folder from the server. */
  refresh: () => void
  /** Select these items in `folderId` (taking the person there first when it is not the folder on screen). */
  reveal: (ids: readonly string[], folderId: string | null) => void
}

/**
 * Moving items into a folder: dropped on a folder, breadcrumb or the sidebar, or chosen in the picker. The items leave the view at
 * once; there is no batch endpoint, so they go one request at a time (two in flight) and one toast reports the whole result,
 * with Undo (also Cmd/Ctrl+Z for 30 s). A name that is taken in the target is refused by the server (409): that item stays.
 */
export function useMoveItems({ hide, refresh, reveal }: Callbacks) {
  const { t } = useI18n()
  const toast = useToast()
  const lastUndo = useRef<{ run: () => void; at: number } | null>(null)

  const failToast = useCallback((cause: unknown) => toast({ text: t(errorKey(cause)) }), [toast, t])

  const undo = useCallback(
    async (moved: readonly FileItem[], origin: string | null) => {
      lastUndo.current = null
      const out = await moveAll(moved, (item) => moveFile(item.id, origin))
      refresh()
      if (out.exists.length > 0) toast({ text: t('files.not_moved_exists', { k: out.exists.length }) })
      else if (out.failed.length > 0) failToast(out.firstError)
      if (out.moved.length === 0) return
      hide(out.moved.map((item) => item.id), false)
      reveal(out.moved.map((item) => item.id), origin)
    },
    [refresh, hide, reveal, toast, t, failToast],
  )

  const move = useCallback(
    async (moving: readonly FileItem[], target: DropTarget, from: string | null) => {
      const ids = moving.map((item) => item.id)
      hide(ids, true)
      const out = await moveAll(moving, (item) => moveFile(item.id, target.id))
      const unmoved = [...out.exists, ...out.failed]
      hide(unmoved.map((item) => item.id), false)
      refresh()
      const run = () => void undo(out.moved, from)
      if (out.moved.length > 0) lastUndo.current = { run, at: Date.now() }
      const show = { label: t('files.show'), run: () => reveal(unmoved.map((item) => item.id), from) }
      const reason = out.exists.length > 0 ? t('files.not_moved_exists', { k: out.exists.length }) : out.failed.length > 0 ? t(errorKey(out.firstError)) : undefined
      if (unmoved.length === 0) {
        const text = moving.length === 1 ? t('files.moved_one', { name: moving[0].name, folder: target.name }) : t('files.moved_n', { n: moving.length, folder: target.name })
        toast({ text, action: { label: t('files.undo'), run } })
      } else if (out.moved.length > 0) {
        toast({ text: t('files.moved_partial', { n: out.moved.length, m: moving.length, folder: target.name }), detail: reason, action: show })
      } else toast({ text: reason ?? '', action: show })
    },
    [hide, refresh, reveal, undo, toast, t],
  )

  // What a drop on a folder, breadcrumb segment or the sidebar does.
  useEffect(() => setDropHandler((dropped: DragSession, target: DropTarget) => void move(dropped.items, target, dropped.from)), [move])

  // Cmd/Ctrl+Z undoes the last move for 30 s, unless a text field is being edited.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'z' || !(event.metaKey || event.ctrlKey) || event.shiftKey) return
      const target = event.target instanceof HTMLElement ? event.target : null
      if (target?.closest('input, textarea, [contenteditable]')) return
      const last = lastUndo.current
      if (!last || Date.now() - last.at > UNDO_WINDOW_MS) return
      event.preventDefault()
      last.run()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return move
}
