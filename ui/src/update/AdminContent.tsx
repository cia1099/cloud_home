import { useCallback, useEffect, useState, type ReactNode } from 'react'
import {
  adminRefusal,
  approveAccount,
  deleteAccount,
  fetchOverview,
  isPasswordError,
  purgeTrash,
  rejectAccount,
  removeChatLink,
  restoreAccount,
  type AdminAccount,
  type AdminOverview,
} from '../api/admin'
import type { ChatApp } from '../api/chat'
import { errorKey } from '../api/errors'
import { appName } from '../chat/model'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Icon } from '../components/Icon'
import { Menu, type MenuAnchor } from '../components/Menu'
import { StateView } from '../components/StateView'
import { useI18n } from '../i18n/useI18n'
import { useSession } from '../session/useSession'
import { useOnline } from '../shell/useOnline'
import { useToast } from '../toast/useToast'
import { ChatGroup } from './ChatGroup'
import { DeleteMemberDialog, EraseDialog } from './MemberDialogs'
import { MemberRow, type MemberActions } from './MemberRow'
import { RegistrationGroup } from './RegistrationGroup'
import { ResetLinkDialog } from './ResetLinkDialog'
import { StorageBar } from './StorageBar'
import { groupAccounts, loadSort, MEMBER_SORTS, RETENTION_DAYS, saveSort, type MemberSort } from './members'
import { storageFigures } from './storage'
import { useAdmin } from './useAdmin'

const SORT_LABEL = { used: 'ad.s_used', files: 'ad.s_files', name: 'ad.s_name' } as const

type Dialog = { kind: 'delete'; account: AdminAccount; expiresAt: string } | { kind: 'erase' | 'reset'; account: AdminAccount } | { kind: 'unlink'; account: AdminAccount; app: ChatApp } | null

function Skeleton() {
  const { t } = useI18n()
  return (
    <div className="au-skel" role="status" aria-busy="true" aria-label={t('loading')}>
      <div className="au-stor">
        <span className="au-sk" style={{ width: '40%', height: 36 }} />
        <span className="au-sk" style={{ height: 16 }} />
      </div>
      <div className="cell-list">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="au-row">
            <span className="au-sk" style={{ width: 40, height: 40, borderRadius: 20 }} />
            <span className="au-sk" style={{ width: '50%' }} />
          </div>
        ))}
      </div>
    </div>
  )
}

function Group({ id, title, children, action }: { id: string; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <div className="au-gl">
        <h2 id={id} className="group-label">
          {title}
        </h2>
        {action}
      </div>
      <ul className="cell-list">{children}</ul>
    </section>
  )
}

/** The unlocked Administration page: storage overview, then people grouped by what needs doing. */
export function AdminContent({ password }: { password: string }) {
  const { t, bytes, locale } = useI18n()
  const toast = useToast()
  const online = useOnline()
  const { recheck } = useAdmin()
  const { session } = useSession()
  const selfId = session.phase === 'authed' ? session.user.id : null

  const [data, setData] = useState<AdminOverview | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [sort, setSort] = useState<MemberSort>(loadSort)
  const [sortMenu, setSortMenu] = useState<MenuAnchor | null>(null)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(
    (signal?: AbortSignal) => {
      fetchOverview(password, signal).then(
        (next) => {
          setData(next)
          setError(null)
        },
        (cause: unknown) => {
        if (signal?.aborted) return
        // The box stopped opening administration to this caller, or the password changed: show the state that explains it.
        if (isPasswordError(cause) || adminRefusal(cause)) recheck()
        else setError(cause)
        },
      )
    },
    [password, recheck],
  )
  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    return () => controller.abort()
  }, [load])

  /** Runs one action, then reloads the list so the row is in its new place; failures say why in a toast. */
  const run = useCallback(
    async (action: () => Promise<unknown>, done?: () => void) => {
      setBusy(true)
      try {
        await action()
        done?.()
      } catch (cause) {
        if (isPasswordError(cause) || adminRefusal(cause)) recheck()
        toast({ text: t(errorKey(cause)) })
      } finally {
        setBusy(false)
        load()
      }
    },
    [load, recheck, t, toast],
  )

  const restore = useCallback(
    (account: AdminAccount) => void run(() => restoreAccount(password, account), () => toast({ text: t('ad.restored_toast', { name: account.username }) })),
    [password, run, t, toast],
  )

  const actions: MemberActions = {
    approve: (a) => void run(() => approveAccount(password, a), () => toast({ text: t('ad.approved_toast', { name: a.username }) })),
    reject: (a) => void run(() => rejectAccount(password, a), () => toast({ text: t('ad.rejected_toast', { name: a.username }) })),
    restore,
    reset: (a) => setDialog({ kind: 'reset', account: a }),
    emptyTrash: (a) => setDialog({ kind: 'erase', account: a }),
    remove: (a) => setDialog({ kind: 'delete', account: a, expiresAt: new Date(Date.now() + RETENTION_DAYS * 86_400_000).toISOString() }),
  }

  if (data === null) {
    return error ? (
      <StateView icon="alert" tone="err" title={t('ad.err')} text={t('ad.err_x')}>
        <button
          type="button"
          className="btn plain"
          onClick={() => {
            setError(null)
            load()
          }}
        >
          {t('retry')}
        </button>
      </StateView>
    ) : (
      <Skeleton />
    )
  }

  const figures = storageFigures(data.items, data.drive_total_bytes, data.drive_free_bytes)
  const groups = groupAccounts(data.items, sort, locale)
  const overviewLabel = `${t('ad.k_files')} ${bytes(figures.files)}, ${t('ad.k_trash')} ${bytes(figures.trash)}, ${t('ad.k_other')} ${bytes(figures.other)}, ${t('ad.k_free')} ${bytes(figures.free)}`
  const row = (account: AdminAccount) => (
    <MemberRow key={account.id} account={account} self={account.id === selfId} total={figures.total} disabled={busy || !online} actions={actions} />
  )

  return (
    <>
      {!online && (
        <p className="au-note acc" role="status">
          <Icon name="wifioff" size={18} />
          <span className="grow">{t('ad.offline_x')}</span>
        </p>
      )}
      <section className="au-stor" aria-labelledby="ad-storage">
        <h2 id="ad-storage" className="group-label au-nopad">
          {t('ad.storage')}
        </h2>
        {figures.low && (
          <p className="au-note">
            <Icon name="alert" size={18} />
            <span className="grow">{t('ad.low')}</span>
          </p>
        )}
        <div className="au-big">
          <b>{t('ad.free_big', { free: bytes(figures.free) })}</b>
          <span>{t('ad.of', { total: bytes(figures.total) })}</span>
        </div>
        <StorageBar files={figures.files} trash={figures.trash} other={figures.other} total={figures.total} label={overviewLabel} />
        <dl className="au-leg">
          {(
            [
              ['f', 'ad.k_files', figures.files],
              ['t', 'ad.k_trash', figures.trash],
              ['o', 'ad.k_other', figures.other],
              ['z', 'ad.k_free', figures.free],
            ] as const
          ).map(([cls, label, size]) => (
            <div key={cls} className={cls}>
              <dt className="k">{t(label)}</dt>
              <dd>{bytes(size)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <RegistrationGroup password={password} online={online} />

      <ChatGroup password={password} accounts={data.items} onRemoveLink={(account, app) => setDialog({ kind: 'unlink', account, app })} />

      {groups.waiting.length > 0 && (
        <Group id="ad-waiting" title={`${t('ad.waiting')} · ${groups.waiting.length}`}>
          {groups.waiting.map(row)}
        </Group>
      )}

      <Group
        id="ad-members"
        title={`${t('ad.members')} · ${groups.members.length}`}
        action={
          <button
            type="button"
            className="btn text"
            aria-haspopup="menu"
            onClick={(event) => {
              const box = event.currentTarget.getBoundingClientRect()
              setSortMenu({ x: box.right - 200, y: box.bottom + 4 })
            }}
          >
            {t('ad.sort')}: {t(SORT_LABEL[sort])}
            <Icon name="chevD" size={14} />
          </button>
        }
      >
        {groups.members.map(row)}
      </Group>

      {groups.inactive.length > 0 && (
        <details className="au-more" open>
          <summary>
            <Icon name="chevR" size={14} />
            {t('ad.inactive')} · {groups.inactive.length}
          </summary>
          <ul className="cell-list">{groups.inactive.map(row)}</ul>
        </details>
      )}

      {sortMenu && (
        <Menu
          anchor={sortMenu}
          label={t('ad.sort')}
          onClose={() => setSortMenu(null)}
          items={MEMBER_SORTS.map((choice) => ({
            label: t(SORT_LABEL[choice]),
            checked: choice === sort,
            onSelect: () => {
              saveSort(choice)
              setSort(choice)
            },
          }))}
        />
      )}

      {dialog?.kind === 'delete' && (
        <DeleteMemberDialog
          account={dialog.account}
          expiresAt={dialog.expiresAt}
          onClose={() => setDialog(null)}
          onConfirm={() =>
            run(
              () => deleteAccount(password, dialog.account),
              () =>
                toast({
                  text: t('ad.deleted_toast', { name: dialog.account.username }),
                  action: { label: t('files.undo'), run: () => restore(dialog.account) },
                }),
            )
          }
        />
      )}
      {dialog?.kind === 'erase' && (
        <EraseDialog
          account={dialog.account}
          onClose={() => setDialog(null)}
          onConfirm={() =>
            run(async () => {
              const result = await purgeTrash(password, dialog.account)
              toast({ text: t('ad.purged_toast', { size: bytes(result.freed_bytes) }) })
            })
          }
        />
      )}
      {dialog?.kind === 'unlink' && (
        <ConfirmDialog
          title={t('ad.chat_rm_t', { name: dialog.account.username, app: appName(dialog.app) })}
          text={t('ad.chat_rm_x', { name: dialog.account.username, app: appName(dialog.app) })}
          confirmLabel={t('admin.acct.unlink')}
          onClose={() => setDialog(null)}
          onConfirm={() => run(() => removeChatLink(password, dialog.account.id, dialog.app), () => toast({ text: t('ad.chat_rm_toast', { name: dialog.account.username, app: appName(dialog.app) }) }))}
        />
      )}
      {dialog?.kind === 'reset' && <ResetLinkDialog password={password} account={dialog.account} onClose={() => setDialog(null)} />}
    </>
  )
}
