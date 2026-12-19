import { useId, useState } from 'react'
import type { AdminAccount } from '../api/admin'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import { typedMatches } from './members'

/** What deleting a member does, before the click: three consequences and until when it can be undone. */
export function DeleteMemberDialog({ account, expiresAt, onConfirm, onClose }: { account: AdminAccount; expiresAt: string; onConfirm: () => Promise<void>; onClose: () => void }) {
  const { t, tn, bytes, shortDate } = useI18n()
  const [busy, setBusy] = useState(false)
  const name = account.username
  return (
    <Dialog title={t('ad.del_t', { name })} onClose={onClose}>
      <ul className="au-eff">
        <li>
          <Icon name="lock" size={18} />
          {t('ad.del_1', { name })}
        </li>
        <li>
          <Icon name="trash" size={18} />
          {tn('ad.del_2', account.file_count, { size: bytes(account.bytes_files + account.bytes_trash) })}
        </li>
        <li>
          <Icon name="share" size={18} />
          {t('ad.del_3')}
        </li>
      </ul>
      <p className="au-fine">{t('ad.del_foot', { name, u: shortDate(expiresAt) })}</p>
      <div className="row-end">
        <button type="button" className="btn plain" autoFocus onClick={onClose}>
          {t('files.cancel')}
        </button>
        <button
          type="button"
          className="btn danger"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            void onConfirm().finally(onClose)
          }}
        >
          {t('ad.del_go')}
        </button>
      </div>
    </Dialog>
  )
}

/** Emptying a Trash for good: the exact amount, then the one typed confirmation of the product (the member's name; Enter never submits). */
export function EraseDialog({ account, onConfirm, onClose }: { account: AdminAccount; onConfirm: () => Promise<void>; onClose: () => void }) {
  const { t, tn, bytes } = useI18n()
  const field = useId()
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const name = account.username
  const deleted = account.deleted_at !== null
  return (
    <Dialog title={t(deleted ? 'ad.purge_t' : 'ad.trash_t', { name })} alert onClose={onClose}>
      <p className="au-note err">
        <Icon name="alert" size={18} />
        <span className="grow">{tn('ad.purge_x', account.trash_file_count, { size: bytes(account.bytes_trash) })}</span>
      </p>
      <p className="hint">{t(deleted ? 'ad.purge_del' : 'ad.purge_act')}</p>
      <div className="field">
        <label htmlFor={field}>
          {t('ad.type_to', { name })}
        </label>
        <input
          id={field}
          className="input"
          type="text"
          value={typed}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
        />
      </div>
      <div className="row-end">
        <button type="button" className="btn plain" onClick={onClose}>
          {t('files.cancel')}
        </button>
        <button
          type="button"
          className="btn danger"
          disabled={busy || !typedMatches(typed, name)}
          onClick={() => {
            setBusy(true)
            void onConfirm().finally(onClose)
          }}
        >
          {t('ad.purge_go')}
        </button>
      </div>
    </Dialog>
  )
}
