import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { errorKey } from '../api/errors'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import type { MessageKey } from '../i18n/messages/en'

/** Asks for an album name: creating (with the number of selected photos that will be added) or renaming. */
export function AlbumNameDialog({
  title,
  submitLabel,
  initial,
  selected = 0,
  onSubmit,
  onClose,
}: {
  title: MessageKey
  submitLabel: MessageKey
  initial: string
  /** How many selected photos go into the new album. */
  selected?: number
  onSubmit: (name: string) => Promise<void>
  onClose: () => void
}) {
  const { t, tn } = useI18n()
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(initial)
  const [touched, setTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const empty = name.trim() === ''

  useEffect(() => input.current?.select(), [])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setTouched(true)
    if (empty) return
    setBusy(true)
    try {
      await onSubmit(name.trim())
      onClose()
    } catch (cause) {
      setFailure(t(errorKey(cause)))
      setBusy(false)
    }
  }

  const error = touched && empty ? t('al.name_required') : failure
  return (
    <Dialog title={t(title)} onClose={onClose}>
      <form onSubmit={(event) => void submit(event)} className="dialog-form" noValidate>
        {selected > 0 && <p className="hint">{tn('al.create_with_sel', selected)}</p>}
        <div className="field">
          <label htmlFor={id}>{t('al.name')}</label>
          <input
            id={id}
            ref={input}
            className="input"
            value={name}
            placeholder={t('al.name_ph')}
            maxLength={100}
            autoComplete="off"
            aria-invalid={error !== null}
            onKeyDown={(event) => {
              // The disabled Create button blocks implicit submission, so Enter on an empty name shows the error itself.
              if (event.key === 'Enter' && empty) {
                event.preventDefault()
                setTouched(true)
              }
            }}
            onChange={(event) => {
              setName(event.target.value)
              setTouched(true)
              setFailure(null)
            }}
          />
        </div>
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
          <button type="submit" className="btn primary" disabled={busy || empty}>
            {t(submitLabel)}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
