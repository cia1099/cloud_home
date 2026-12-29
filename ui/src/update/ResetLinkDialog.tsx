import { useEffect, useRef, useState } from 'react'
import { createResetLink, type AdminAccount, type ResetLink } from '../api/admin'
import { errorKey } from '../api/errors'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import { useCopy } from '../copy/useCopy'
import { lifetime } from './resetLink'

/** The dialog that creates a one-time reset link; the link is shown once, so closing before copying asks first. */
export function ResetLinkDialog({ password, account, onClose }: { password: string; account: AdminAccount; onClose: () => void }) {
  const { t, locale } = useI18n()
  const { copy: copyWith, manual } = useCopy()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // `time` is how long the link lives, worked out when it was created.
  const [link, setLink] = useState<(ResetLink & { time: string }) | null>(null)
  const [copied, setCopied] = useState(false)
  const [warn, setWarn] = useState(false)
  const copyButton = useRef<HTMLButtonElement>(null)
  // The pressed Create Link is gone with its step: the next one is Copy Link.
  useEffect(() => {
    if (link) copyButton.current?.focus()
  }, [link])

  const create = () => {
    setBusy(true)
    setError(null)
    createResetLink(password, account.id)
      .then(
        (created) => {
          const { value, unit } = lifetime(created.expires_at, Date.now())
          setLink({ ...created, time: new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'long' }).format(value) })
        },
        (cause: unknown) => setError(t(errorKey(cause))),
      )
      .finally(() => setBusy(false))
  }

  const copy = (button: HTMLElement) => {
    if (!link) return
    void copyWith(button, link.url, { text: t('share.link_copied') }, 'below', () => {
      setCopied(true)
      setWarn(false)
    })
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

  return (
      <Dialog title={t('admin.acct.ready_t')} onClose={dismiss}>
        <p className="hint">{t('admin.acct.ready_x', { time: link.time, name: account.username })}</p>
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
          <button ref={copyButton} type="button" className="btn plain" onClick={(event) => copy(event.currentTarget)}>
            <Icon name={copied ? 'check' : 'copy'} size={16} />
            {t('share.copy_link')}
          </button>
          <button type="button" className="btn primary" onClick={onClose}>
            {t('share.done')}
          </button>
        </div>
        {manual}
      </Dialog>
  )
}
