import { useEffect, useId, useRef } from 'react'
import { useI18n } from '../i18n/useI18n'

/** Text that nothing could copy: in a field, selected, with how to copy it by hand under it until that was done. */
export function CopyField({ text, how, onCopy }: { text: string; how: string | null; onCopy: () => void }) {
  const { t } = useI18n()
  const howId = useId()
  const field = useRef<HTMLInputElement>(null)
  // After a dialog around it has opened (its layout effect runs first).
  useEffect(() => {
    field.current?.focus()
    field.current?.select()
  }, [])
  return (
    <div className="copy-field">
      <input
        ref={field}
        className="input"
        readOnly
        value={text}
        aria-label={t(/^https?:/.test(text) ? 'copy.field' : 'copy.field_text')}
        aria-describedby={how === null ? undefined : howId}
        onFocus={(event) => event.currentTarget.select()}
        onClick={(event) => event.currentTarget.select()}
        onCopy={onCopy}
      />
      {how !== null && (
        <p id={howId} className="hint" role="status">
          {how}
        </p>
      )}
    </div>
  )
}
