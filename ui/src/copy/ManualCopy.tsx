import { useEffect, useId, useRef, type SyntheticEvent } from 'react'
import { Dialog } from '../components/Dialog'
import { useI18n } from '../i18n/useI18n'

const stop = (event: SyntheticEvent) => event.stopPropagation()
/** The caller may be a viewer with its own keys: what happens in the dialog stays in it. */
const KEPT_INSIDE = { onKeyDown: stop, onCancel: stop, onPointerDown: stop, onPointerUp: stop }

/** Nothing could copy: the text, selected, and how to copy it by hand. */
export function ManualCopy({ text, how, onClose }: { text: string; how: string; onClose: () => void }) {
  const { t } = useI18n()
  const howId = useId()
  const field = useRef<HTMLTextAreaElement>(null)
  // After the dialog opened (its effect runs first).
  useEffect(() => {
    field.current?.focus()
    field.current?.select()
  }, [])
  return (
    <div className="copy-manual" {...KEPT_INSIDE}>
      <Dialog title={t('copy.title')} onClose={onClose}>
        <p id={howId} className="hint">
          {how}
        </p>
        <textarea ref={field} className="input copy-text" readOnly rows={3} value={text} aria-label={t('copy.title')} aria-describedby={howId} onFocus={(event) => event.currentTarget.select()} />
        <div className="row-end">
          <button type="button" className="btn primary" onClick={onClose}>
            {t('share.done')}
          </button>
        </div>
      </Dialog>
    </div>
  )
}
