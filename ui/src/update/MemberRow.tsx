import { useState, type MouseEvent } from 'react'
import type { AdminAccount } from '../api/admin'
import { Icon } from '../components/Icon'
import { Menu, type MenuItem } from '../components/Menu'
import { useI18n } from '../i18n/useI18n'
import { StorageBar } from './StorageBar'
import { isDeleted } from './members'
import { shareLabel } from './storage'

export interface MemberActions {
  approve: (account: AdminAccount) => void
  reject: (account: AdminAccount) => void
  restore: (account: AdminAccount) => void
  reset: (account: AdminAccount) => void
  unlink: (account: AdminAccount) => void
  emptyTrash: (account: AdminAccount) => void
  remove: (account: AdminAccount) => void
}

/** The row menu: what is possible for this account in its state; Delete Member is always last and red. */
function menuItems(account: AdminAccount, self: boolean, t: ReturnType<typeof useI18n>['t'], actions: MemberActions): MenuItem[] {
  const items: MenuItem[] = []
  if (!isDeleted(account) && account.approval_status === 'pending') return items
  if (isDeleted(account)) {
    if (account.bytes_trash > 0) items.push({ label: t('ad.erase'), icon: 'trash', danger: true, onSelect: () => actions.emptyTrash(account) })
    return items
  }
  if (account.approval_status === 'rejected') {
    items.push({ label: t('ad.approve'), icon: 'check', onSelect: () => actions.approve(account) })
  } else if (account.approval_status === 'approved') {
    items.push({ label: t('ad.reset'), icon: 'link', onSelect: () => actions.reset(account) })
    if (account.chat_linked) items.push({ label: t('admin.acct.unlink'), icon: 'chat', onSelect: () => actions.unlink(account) })
    if (account.bytes_trash > 0) items.push({ label: t('ad.empty_trash'), icon: 'trash', danger: true, onSelect: () => actions.emptyTrash(account) })
  }
  items.push(
    self
      ? { label: t('ad.delete_self'), icon: 'users', disabled: true, separated: items.length > 0, onSelect: () => undefined }
      : { label: t('ad.delete'), icon: 'users', danger: true, separated: items.length > 0, onSelect: () => actions.remove(account) },
  )
  return items
}

/** One person: avatar, name and status, what they use, and the actions that fit their state. */
export function MemberRow({ account, self, total, disabled, actions }: { account: AdminAccount; self: boolean; total: number; disabled: boolean; actions: MemberActions }) {
  const { t, tn, bytes, locale, shortDate } = useI18n()
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const deleted = isDeleted(account)
  const status = account.approval_status
  const pending = !deleted && status === 'pending'
  const rejected = !deleted && status === 'rejected'
  const used = account.bytes_files + account.bytes_trash
  const percent = (fraction: number) => new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(fraction)
  const items = menuItems(account, self, t, actions)
  const showBar = !pending && !rejected

  let sub: string
  if (pending) sub = t('ad.requested', { d: shortDate(account.created_at) })
  else if (rejected) sub = account.approval_decided_at ? t('ad.rejected_on', { d: shortDate(account.approval_decided_at) }) : t('ad.rejected')
  else if (deleted) sub = account.trash_expires_at && account.deleted_at ? t('ad.deleted_keep', { d: shortDate(account.deleted_at), u: shortDate(account.trash_expires_at) }) : t('ad.deleted_gone', { d: shortDate(account.deleted_at ?? '') })
  else sub = `${tn('ad.n_files', account.file_count)} · ${t('ad.trash_sz', { size: bytes(account.bytes_trash) })}`

  const open = (event: MouseEvent) => {
    event.preventDefault()
    setMenu({ x: event.clientX, y: event.clientY })
  }
  const openFromButton = (event: MouseEvent<HTMLButtonElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    setMenu({ x: box.right - 220, y: box.bottom + 4 })
  }

  return (
    <li className={deleted || rejected ? 'au-row gone' : 'au-row'} onContextMenu={items.length > 0 ? open : undefined}>
      <span className="au-avatar" aria-hidden="true">
        {Array.from(account.username)[0]?.toUpperCase()}
      </span>
      <div className="mid">
        <div className={pending ? 'nm pend' : 'nm'}>
          <span className="trunc">{account.username}</span>
          {self && <span className="chip">{t('ad.you')}</span>}
          {pending && (
            <span className="chip warn">
              <Icon name="clock" size={12} />
              {t('ad.pending')}
            </span>
          )}
          {rejected && (
            <span className="chip err">
              <Icon name="x" size={12} />
              {t('ad.rejected')}
            </span>
          )}
          {account.chat_unreachable && !deleted && (
            <span className="chip warn">
              <Icon name="alert" size={12} />
              {t('ad.chat_unreach')}
            </span>
          )}
          {deleted && (
            <span className="chip">
              <Icon name="trash" size={12} />
              {t('ad.deleted')}
            </span>
          )}
        </div>
        <div className="sub">{sub}</div>
        {account.chat_unreachable && !deleted && <div className="sub">{t('ad.chat_unreach_x')}</div>}
      </div>
      {showBar && (
        <div className="au-mb">
          <div className="sz">
            <b>{bytes(used)}</b>
            <span>{shareLabel(used, total, percent)}</span>
          </div>
          <StorageBar
            small
            files={account.bytes_files}
            trash={account.bytes_trash}
            total={total}
            label={t('ad.bar_label', { name: account.username, used: bytes(used), files: bytes(account.bytes_files), trash: bytes(account.bytes_trash) })}
          />
        </div>
      )}
      <div className={pending || rejected ? 'au-acts inl' : 'au-acts'}>
        {(pending || rejected) && (
          <>
            <button type="button" className={pending ? 'btn primary' : 'btn tint'} disabled={disabled} onClick={() => actions.approve(account)}>
              {t('ad.approve')}
            </button>
            {pending && (
              <button type="button" className="btn plain" disabled={disabled} onClick={() => actions.reject(account)}>
                {t('ad.reject')}
              </button>
            )}
          </>
        )}
        {deleted && (
          <button type="button" className="btn tint" disabled={disabled} onClick={() => actions.restore(account)}>
            {t('trash.restore')}
          </button>
        )}
        {items.length > 0 && (
          <button type="button" className="ibtn" aria-label={t('ad.more', { name: account.username })} aria-haspopup="menu" disabled={disabled} onClick={openFromButton}>
            <Icon name="more" size={20} />
          </button>
        )}
      </div>
      {menu && <Menu anchor={menu} items={items} label={t('ad.more', { name: account.username })} onClose={() => setMenu(null)} />}
    </li>
  )
}
