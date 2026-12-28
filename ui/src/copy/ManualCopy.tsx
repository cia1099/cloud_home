import { useEffect, useId, useRef, type SyntheticEvent } from 'react'
import { Dialog } from '../components/Dialog'
import { useI18n } from '../i18n/useI18n'

const stop = (event: SyntheticEvent) => event.stopPropagation()
/** The caller may be a viewer with its own keys: what happens in the dialog stays in it. */
const KEPT_INSIDE = { onKeyDown: stop, onCancel: stop, onPointerDown: stop, onPointerUp: stop }

/** Nothing could copy: the text, selected, and how to copy it by hand. `title` is the name of the button pressed. */
export function ManualCopy({ title, text, how, onClose }: { title: string; text: string; how: string; onClose: () => void }) {
  const { t } = useI18n()
  const howId = useId()
  const field = useRef<HTMLInputElement>(null)
  // After the dialog opened (its effect runs first).
  useEffect(() => {
    field.current?.focus()
    field.current?.select()
  }, [])
  return (
    <div className="copy-manual" {...KEPT_INSIDE}>
      <Dialog title={title} onClose={onClose}>
        <input ref={field} className="input" readOnly value={text} aria-label={t(/^https?:/.test(text) ? 'copy.field' : 'copy.field_text')} aria-describedby={howId} onFocus={(event) => event.currentTarget.select()} />
        <p id={howId} className="hint" role="status">
          {how}
        </p>
        <div className="row-end">
          <button type="button" className="btn primary" onClick={onClose}>
            {t('preview.close')}
          </button>
        </div>
      </Dialog>
    </div>
  )
}
