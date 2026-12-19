import { useId, useState, type FormEvent } from 'react'
import { ApiError } from '../api/client'
import { adminRefusal, isPasswordError } from '../api/admin'
import { errorKey } from '../api/errors'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import type { MessageKey } from '../i18n/messages/en'

/** The administrator-password form: one field, the wrong-password line in place, Enter submits. Used by the Administration page and by the unlock sheet. */
export function PasswordForm({ text, onSubmit, onCancel, autoFocus = true }: { text: MessageKey; onSubmit: (password: string) => Promise<void>; onCancel?: () => void; autoFocus?: boolean }) {
  const { t } = useI18n()
  const id = useId()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    onSubmit(password).catch((cause: unknown) => {
      setBusy(false)
      const refusal = adminRefusal(cause)
      if (refusal) setError(t(refusal.kind === 'disabled' ? 'ad.off_x' : 'ad.remote_x'))
      else setError(isPasswordError(cause) || (cause instanceof ApiError && cause.status === 401) ? t('pw.wrong') : t(errorKey(cause)))
    })
  }

  return (
    <form className="dialog-form" onSubmit={submit}>
      <p className="hint">{t(text)}</p>
      <div className="field">
        <label htmlFor={id}>{t('pw.title')}</label>
        <input
          id={id}
          className="input"
          type="password"
          autoComplete="off"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-err` : undefined}
          autoFocus={autoFocus}
          required
        />
        {error && (
          <p id={`${id}-err`} className="hint err" role="alert">
            <Icon name="alert" size={14} />
            {error}
          </p>
        )}
      </div>
      <p className="hint">{t('pw.ask')}</p>
      <div className="row-end">
        {onCancel && (
          <button type="button" className="btn plain" onClick={onCancel}>
            {t('files.cancel')}
          </button>
        )}
        <button type="submit" className="btn primary" disabled={busy || password === ''}>
          {t('pw.go')}
        </button>
      </div>
    </form>
  )
}
