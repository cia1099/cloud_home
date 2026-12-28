import { useEffect, useId, useRef, useState, type ReactNode, type SyntheticEvent } from 'react'
import { Dialog } from '../components/Dialog'
import { useCoarse } from '../files/useCoarse'
import { useI18n } from '../i18n/useI18n'
import { isApple } from '../maps/directions'
import { useToast, type ToastOptions } from '../toast/useToast'
import { copyText } from './copyText'

const stop = (event: SyntheticEvent) => event.stopPropagation()
/** The caller may be a viewer with its own keys: what happens in the dialog stays in it. */
const KEPT_INSIDE = { onKeyDown: stop, onCancel: stop, onPointerDown: stop, onPointerUp: stop }

/**
 * Every copy button of the app: `copy` copies and shows `done`. When nothing can copy, the text is left selected and the
 * person is told how to copy it: in `field` when the screen already shows the text in one, else in the dialog that the
 * caller renders as `manual`.
 */
export function useCopy(): { copy: (near: HTMLElement, text: string, done: ToastOptions, field?: HTMLInputElement | null) => Promise<boolean>; manual: ReactNode } {
  const { t } = useI18n()
  const toast = useToast()
  const coarse = useCoarse()
  const [text, setText] = useState<string | null>(null)
  const how = t(coarse ? 'copy.touch' : isApple(navigator.userAgent) ? 'copy.cmd' : 'copy.ctrl')

  const copy = async (near: HTMLElement, value: string, done: ToastOptions, field?: HTMLInputElement | null) => {
    const copied = await copyText(value, near)
    if (copied) toast(done)
    else if (field) {
      field.focus()
      field.setSelectionRange(0, value.length)
      toast({ text: how })
    } else setText(value)
    return copied
  }

  return { copy, manual: text === null ? null : <ManualCopy text={text} how={how} onClose={() => setText(null)} /> }
}

function ManualCopy({ text, how, onClose }: { text: string; how: string; onClose: () => void }) {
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
