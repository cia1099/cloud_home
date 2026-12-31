import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { ApiError } from '../api/client'
import { errorKey } from '../api/errors'
import { getFile, trashFile } from '../api/files'
import { deleteForever, emptyTrash, listTrash, restoreTrashItem, type TrashItem } from '../api/trash'
import { ConfirmDialog } from '../components/ConfirmDialog'
import type { Anchor } from '../components/floating'
import { Icon } from '../components/Icon'
import { Menu } from '../components/Menu'
import { useRowSelection } from '../components/rowSelection'
import { ListSkeleton, LoadError, StateView } from '../components/StateView'
import { VirtualRows } from '../components/VirtualRows'
import { useNow } from '../data/useNow'
import { useRemote } from '../data/useRemote'
import { FileGlyph } from '../files/FileGlyph'
import { SelectionAction, SelectionBar } from '../files/Toolbar'
import { useI18n } from '../i18n/useI18n'
import { useBreakpoint } from '../photos/useBreakpoint'
import { useStreamEvent } from '../sse/useEventStream'
import { useToast } from '../toast/useToast'
import { daysLeft, isUrgent } from '../trash/model'
import { usePageTitle } from '../shell/usePageTitle'

const ROW_HEIGHT = 76

type Confirm = { kind: 'one'; item: TrashItem } | { kind: 'many'; items: TrashItem[] } | { kind: 'all' } | null

const NO_ITEMS: TrashItem[] = []
const keyOf = (item: TrashItem) => item.id

function DaysChip({ expiresAt }: { expiresAt: string }) {
  const { t, tn } = useI18n()
  const days = daysLeft(expiresAt, useNow())
  const urgent = isUrgent(days)
  return (
    <span className={urgent ? 'chip warn' : 'chip'}>
      {urgent && <Icon name="clock" size={13} />}
      {days === 0 ? t('trash.today') : tn('trash.days_left', days)}
    </span>
  )
}

/** The Trash: restore, delete forever and empty; entries show how many days are left before they go. */
export function TrashPage() {
  const { t, tn, bytes, shortDate } = useI18n()
  usePageTitle(t('trash.title'))
  // A phone has room for the days left and the size: the days left say what the date would.
  const phone = useBreakpoint() === 'phone'
  const toast = useToast()
  const { state, reload } = useRemote(listTrash)
  const [confirm, setConfirm] = useState<Confirm>(null)
  /** The open menu of a row, and what it acts on. */
  const [menu, setMenu] = useState<{ at: Anchor; items: TrashItem[] } | null>(null)
  const closeMenu = useCallback(() => setMenu(null), [])

  useStreamEvent('files', reload)

  const fail = useCallback((cause: unknown) => toast({ text: t(errorKey(cause)) }), [toast, t])

  const restore = useCallback(
    async (item: TrashItem) => {
      try {
        const file = await restoreTrashItem(item.id)
        let folder = t('nav.files')
        if (file.parent_id) folder = await getFile(file.parent_id).then((parent) => parent.name, () => folder)
        reload()
        toast({
          text: t('trash.restored_to', { folder }),
          action: {
            label: t('files.undo'),
            run: () => {
              trashFile(file.id).catch(fail).finally(reload)
            },
          },
        })
      } catch (cause) {
        // 404: the entry was already gone (for example purged on another device); the list is stale.
        if (!(cause instanceof ApiError && cause.status === 404)) fail(cause)
        reload()
      }
    },
    [reload, toast, fail, t],
  )

  const restoreMany = useCallback(
    async (picked: TrashItem[]) => {
      const results = await Promise.allSettled(picked.map((item) => restoreTrashItem(item.id)))
      const restored = results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []))
      // 404: the entry was already gone (for example purged on another device); only other failures are shown.
      const failed = results.find((result) => result.status === 'rejected' && !(result.reason instanceof ApiError && result.reason.status === 404))
      if (failed?.status === 'rejected') fail(failed.reason)
      reload()
      if (restored.length === 0) return
      toast({
        text: t('trash.restored_many', { n: restored.length }),
        action: {
          label: t('files.undo'),
          run: () => {
            void Promise.allSettled(restored.map((file) => trashFile(file.id))).finally(reload)
          },
        },
      })
    },
    [reload, toast, fail, t],
  )

  const items = state.status === 'ready' ? state.data : NO_ITEMS
  const order = useMemo(() => items.map(keyOf), [items])
  const selection = useRowSelection(order, confirm === null)
  const picked = items.filter((item) => selection.selected.has(item.id))
  const totalBytes = items.reduce((sum, item) => sum + item.size_bytes, 0)

  const restoreAll = (chosen: TrashItem[]) => void (chosen.length === 1 ? restore(chosen[0]) : restoreMany(chosen))
  const askDelete = (chosen: TrashItem[]) => setConfirm(chosen.length === 1 ? { kind: 'one', item: chosen[0] } : { kind: 'many', items: chosen })
  /** Right-click: on a selected row the menu acts on the whole selection, on another one that row becomes the selection. */
  const rightClick = (item: TrashItem, at: Anchor) => {
    const inSelection = selection.selected.has(item.id)
    if (!inSelection) selection.select(item.id, 'replace')
    setMenu({ at, items: inSelection ? picked : [item] })
  }

  /** What stands where the rows would be. */
  let instead: ReactNode
  if (state.status === 'loading') instead = <ListSkeleton />
  else if (state.status === 'error') instead = <LoadError error={state.error} onRetry={reload} />
  else instead = <StateView icon="trash" tone="gray" title={t('trash.empty.title')} text={t('trash.empty.text')} />

  return (
    <div className="lpage">
      <div className={picked.length > 0 ? 'bar sel' : 'bar'}>
        {picked.length > 0 ? (
          <SelectionBar count={picked.length} group={selection.all ? t('trash.title') : undefined} quiet={selection.dragging} onClear={selection.clear}>
            <SelectionAction icon="restore" label={t('trash.restore')} onClick={() => restoreAll(picked)} />
            <SelectionAction icon="trash" label={t('trash.delete_forever')} danger onClick={() => askDelete(picked)} />
          </SelectionBar>
        ) : (
          <span className="bar-title" aria-hidden="true">{t('trash.title')}</span>
        )}
      </div>
      <VirtualRows
        items={items}
        rowHeight={ROW_HEIGHT}
        itemKey={keyOf}
        label={t('trash.items')}
        selection={selection}
        onMenu={rightClick}
        instead={instead}
        header={
          <div className="phead trash-head">
            <h1 className="h1">{t('trash.title')}</h1>
            {items.length > 0 && (
              <button type="button" className="btn plain danger-text" onClick={() => setConfirm({ kind: 'all' })}>
                {t('trash.empty_trash')}
              </button>
            )}
            <p className="small">{t('trash.note')}</p>
          </div>
        }
        render={(item) => {
          const size = item.file_type === 'file' ? bytes(item.size_bytes) : null
          return (
            <>
              <span className="rico">
                <FileGlyph item={{ id: item.file_id, name: item.name, file_type: item.file_type, mime_type: null, color: item.color }} size={40} />
              </span>
              <span className="rtext">
                <span className="rname"><span className="rlabel">{item.name}</span></span>
                {phone ? (
                  <span className="rmeta">
                    <DaysChip expiresAt={item.expires_at} />
                    {size && <span className="small rclip">{size}</span>}
                  </span>
                ) : (
                  <span className="rmeta">
                    <span className="small rclip">
                      {[size, item.original_folder === null ? null : t('trash.from', { folder: item.original_folder }), t('trash.deleted_on', { date: shortDate(item.deleted_at) })].filter(Boolean).join(' · ')}
                    </span>
                    <DaysChip expiresAt={item.expires_at} />
                  </span>
                )}
              </span>
              <span className="racts quiet">
                <span className="rover">
                  <button type="button" className="btn plain" aria-label={`${t('trash.restore')}: ${item.name}`} onClick={() => void restore(item)}>
                    <Icon name="restore" size={18} />
                    <span className="btn-label">{t('trash.restore')}</span>
                  </button>
                  <button type="button" className="btn plain danger-text" aria-label={`${t('trash.delete_forever')}: ${item.name}`} onClick={() => askDelete([item])}>
                    <Icon name="trash" size={18} />
                    <span className="btn-label">{t('trash.delete_forever')}</span>
                  </button>
                </span>
                <button type="button" className="ibtn" aria-label={t('files.actions', { name: item.name })} aria-haspopup="menu" onClick={(event) => setMenu({ at: event.currentTarget, items: [item] })}>
                  <Icon name="more" size={18} />
                </button>
              </span>
            </>
          )
        }}
      />
      {menu && (
        <Menu
          anchor={menu.at}
          label={menu.items.length === 1 ? t('files.actions', { name: menu.items[0].name }) : tn('files.selected', menu.items.length)}
          onClose={closeMenu}
          items={[
            { label: t('trash.restore'), icon: 'restore', onSelect: () => restoreAll(menu.items) },
            { label: t('trash.delete_forever_menu'), icon: 'trash', danger: true, separated: true, onSelect: () => askDelete(menu.items) },
          ]}
        />
      )}
      {confirm?.kind === 'one' && (
        <ConfirmDialog
          title={t('trash.confirm_delete.title', { name: confirm.item.name })}
          text={t('trash.confirm_delete.text')}
          confirmLabel={t('trash.delete_forever')}
          onClose={() => setConfirm(null)}
          onConfirm={() => deleteForever(confirm.item.id).then(() => undefined, fail).finally(reload)}
        />
      )}
      {confirm?.kind === 'many' && (
        <ConfirmDialog
          title={t('trash.confirm_delete_many.title', { n: confirm.items.length })}
          text={t('trash.confirm_delete_many.text')}
          confirmLabel={t('trash.delete_forever')}
          onClose={() => setConfirm(null)}
          onConfirm={() =>
            Promise.all(confirm.items.map((item) => deleteForever(item.id).then(() => undefined, fail))).then(() => undefined).finally(reload)
          }
        />
      )}
      {confirm?.kind === 'all' && (
        <ConfirmDialog
          title={t('trash.confirm_empty.title')}
          text={tn('trash.confirm_empty.text', items.length, { size: bytes(totalBytes) })}
          confirmLabel={t('trash.empty_trash')}
          onClose={() => setConfirm(null)}
          onConfirm={() => emptyTrash().then(() => undefined, fail).finally(reload)}
        />
      )}
    </div>
  )
}
