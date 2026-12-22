import { useState } from 'react'
import { Dialog } from './Dialog'
import { useI18n } from '../i18n/useI18n'

/** The alert for irreversible actions (Delete Forever, Empty Trash, Stop Sharing): centred, one paragraph per entry of `text`, the action full width above Cancel. Closes itself after `onConfirm`. */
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
        <button type="button" className="btn plain" onClick={onClose}>
          {t('files.cancel')}
        </button>
      </div>
    </Dialog>
  )
}
