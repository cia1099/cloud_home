import { useEffect, useRef, useState } from 'react'
import { Dialog } from './Dialog'
import { useI18n } from '../i18n/useI18n'

/** The alert for irreversible actions (Delete Forever, Empty Trash, Stop Sharing): centred, one paragraph per entry of `text`, the action full width above Cancel, which has the focus. Closes itself after `onConfirm`. */
export function ConfirmDialog({
  title,
  text,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  title: string
  text: string | readonly string[]
  confirmLabel: string
  onConfirm: () => Promise<void>
  onClose: () => void
}) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const cancel = useRef<HTMLButtonElement>(null)
  // The focus starts on Cancel, so that Enter never destroys anything. (This effect runs after the dialog has opened.)
  useEffect(() => cancel.current?.focus(), [])
  return (
    <Dialog title={title} alert onClose={onClose}>
      {[text].flat().map((paragraph) => (
        <p key={paragraph} className="hint alert-text">
          {paragraph}
        </p>
      ))}
      <div className="alert-actions">
        <button
          type="button"
          className="btn danger"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            void onConfirm().finally(onClose)
          }}
        >
          {confirmLabel}
        </button>
        <button ref={cancel} type="button" className="btn plain" onClick={onClose}>
          {t('files.cancel')}
        </button>
      </div>
    </Dialog>
  )
}
