import { useEffect, useRef } from 'react'
import { Dialog } from '../../components/Dialog'
import { useI18n } from '../../i18n/useI18n'

/** The alert for leaving a document with unsaved changes (design/app-spec.md 13.4): Save is the default, Esc keeps editing. */
export function UnsavedDialog({ name, saving, onSave, onDiscard, onKeep }: { name: string; saving: boolean; onSave: () => void; onDiscard: () => void; onKeep: () => void }) {
  const { t } = useI18n()
  const save = useRef<HTMLButtonElement>(null)
  // After the dialog has opened (a child's effect runs first), so that Enter saves.
  useEffect(() => save.current?.focus(), [])
  return (
    <Dialog title={t('md.unsaved_title', { name })} alert onClose={onKeep}>
      <p className="hint alert-text">{t('md.unsaved_text')}</p>
      <div className="alert-actions">
        <button ref={save} type="button" className="btn primary" disabled={saving} onClick={onSave}>
          {t('md.save')}
        </button>
        <button type="button" className="btn plain danger-text" disabled={saving} onClick={onDiscard}>
          {t('md.discard')}
        </button>
        <button type="button" className="btn plain" onClick={onKeep}>
          {t('md.keep_editing')}
        </button>
      </div>
    </Dialog>
  )
}
