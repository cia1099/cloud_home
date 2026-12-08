import { useCallback, useEffect, useState } from 'react'
import { createResetLink, listAccounts, type AdminAccount, type ResetLink } from '../api/admin'
import { errorKey } from '../api/errors'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import { useToast } from '../toast/useToast'
import { lifetime, resetBlockedReason } from './resetLink'

/** The dialog that creates a one-time reset link; the link is shown once, so closing before copying asks first. */
function ResetLinkDialog({ password, account, onClose }: { password: string; account: AdminAccount; onClose: () => void }) {
  const { t, locale } = useI18n()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [link, setLink] = useState<ResetLink | null>(null)
  const [copied, setCopied] = useState(false)
  const [warn, setWarn] = useState(false)

  const create = () => {
    setBusy(true)
    setError(null)
    createResetLink(password, account.id).then(setLink, (cause: unknown) => setError(t(errorKey(cause)))).finally(() => setBusy(false))
  }

  const copy = () => {
    if (!link) return
    navigator.clipboard.writeText(link.url).then(
      () => {
        setCopied(true)
        setWarn(false)
        toast({ text: t('admin.acct.copied') })
      },
      () => toast({ text: t('error.UNKNOWN') }),
    )
  }

  // Backdrop click and Esc: an unseen link cannot be brought back, so ask before dropping it.
  const dismiss = () => {
    if (link && !copied) setWarn(true)
    else onClose()
  }

  if (!link) {
    return (
      <Dialog title={t('admin.acct.dlg_t', { name: account.username })} onClose={onClose}>
        <p className="hint">{t('admin.acct.dlg_x')}</p>
        {error && (
          <p className="hint err" role="alert">
            <Icon name="alert" size={14} />
            {error}
          </p>
        )}
        <div className="row-end">
          <button type="button" className="btn plain" onClick={onClose}>
            {t('files.cancel')}
          </button>
          <button type="button" className="btn primary" disabled={busy} onClick={create}>
            {t('admin.acct.create')}
          </button>
        </div>
      </Dialog>
    )
  }

  const { value, unit } = lifetime(link.expires_at, Date.now())
  const time = new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'long' }).format(value)
  return (
    <Dialog title={t('admin.acct.ready_t')} onClose={dismiss}>
      <p className="hint">{t('admin.acct.ready_x', { time, name: account.username })}</p>
      <code className="reset-url" tabIndex={0}>
        {link.url}
      </code>
      {link.chat_notified && <p className="hint">{t('admin.acct.notified', { name: account.username })}</p>}
      <div role="alert">
        {warn && (
          <p className="notice">
            <Icon name="alert" size={18} />
            {t('admin.acct.close_warn')}
          </p>
        )}
      </div>
      <div className="row-end">
        <button type="button" className="btn plain" onClick={copy}>
          <Icon name={copied ? 'check' : 'copy'} size={16} />
          {t('share.copy_link')}
        </button>
        <button type="button" className="btn primary" onClick={onClose}>
          {t('share.done')}
        </button>
      </div>
    </Dialog>
  )
}

/** The accounts of this box, each with *Create Reset Link* (R-092); pending and rejected accounts say why they cannot. */
export function AccountsPanel({ password }: { password: string }) {
  const { t } = useI18n()
  const [accounts, setAccounts] = useState<AdminAccount[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [target, setTarget] = useState<AdminAccount | null>(null)

  const load = useCallback(() => {
    setError(null)
    listAccounts(password).then(
      (items) => setAccounts(items.filter((a) => a.deleted_at === null)),
      (cause: unknown) => setError(t(errorKey(cause))),
    )
  }, [password, t])

  useEffect(load, [load])

  return (
    <section aria-labelledby="acct-h">
      <h2 id="acct-h" className="group-label">
        {t('admin.acct.title')}
      </h2>
      {error ? (
        <div className="upd-card upd-hero">
          <p className="hint err upd-hero-text" role="alert">
            <Icon name="alert" size={14} />
            {error}
          </p>
          <button type="button" className="btn plain" onClick={load}>
            {t('retry')}
          </button>
        </div>
      ) : !accounts ? (
        <div className="upd-card" role="status" aria-label={t('loading')}>
          <Icon name="spinner" size={22} className="spin" />
        </div>
      ) : accounts.length === 0 ? (
        <p className="hint">{t('admin.acct.empty')}</p>
      ) : (
        <ul className="cell-list acct-list">
          {accounts.map((account) => {
            const reason = resetBlockedReason(account)
            const status = account.approval_status
            return (
              <li key={account.id} className="cell">
                <span className="acct-text">
                  <span className="lbl">{account.username}</span>
                  <span className={status === 'approved' ? 'chip ok' : status === 'pending' ? 'chip warn' : 'chip err'}>
                    <Icon name={status === 'approved' ? 'check' : status === 'pending' ? 'clock' : 'alert'} size={12} />
                    {t(status === 'approved' ? 'admin.acct.active' : status === 'pending' ? 'admin.acct.waiting' : 'admin.acct.rejected')}
                  </span>
                  {reason && (
                    <span id={`acct-${account.id}-why`} className="hint">
                      {t(reason)}
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  className="btn plain"
                  disabled={reason !== null}
                  aria-describedby={reason ? `acct-${account.id}-why` : undefined}
                  onClick={() => setTarget(account)}
                >
                  {t('admin.acct.make')}
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {target && <ResetLinkDialog password={password} account={target} onClose={() => setTarget(null)} />}
    </section>
  )
}
