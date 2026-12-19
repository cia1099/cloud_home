import { useState } from 'react'
import { createResetLink, type AdminAccount, type ResetLink } from '../api/admin'
import { errorKey } from '../api/errors'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import { useToast } from '../toast/useToast'
import { lifetime } from './resetLink'

/** The dialog that creates a one-time reset link; the link is shown once, so closing before copying asks first. */
export function ResetLinkDialog({ password, account, onClose }: { password: string; account: AdminAccount; onClose: () => void }) {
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
      <Dialog title={t('ad.reset_t', { name: account.username })} onClose={onClose}>
        <p className="hint">{t('ad.reset_x')}</p>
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
            {t('ad.reset_go')}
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
