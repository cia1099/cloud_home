import { useState, type ReactNode } from 'react'
import { useCoarse } from '../files/useCoarse'
import { useI18n } from '../i18n/useI18n'
import { isApple } from '../maps/directions'
import { useToast, type ToastOptions } from '../toast/useToast'
import { copyText } from './copyText'
import { ManualCopy } from './ManualCopy'

/**
 * Every copy button of the app: `copy` copies and shows `done`. When nothing can copy, the text is left selected and the
 * person is told how to copy it: in `field` when the screen already shows the text in one, else in the dialog that the
 * caller renders as `manual`.
 */
export function useCopy(): { copy: (near: HTMLElement, text: string, done: ToastOptions, field?: HTMLInputElement | null) => Promise<boolean>; manual: ReactNode } {
  const { t } = useI18n()
  const toast = useToast()
  const coarse = useCoarse()
  const [manual, setManual] = useState<{ title: string; text: string } | null>(null)
  const how = t(coarse ? 'copy.touch' : isApple(navigator.userAgent) ? 'copy.cmd' : 'copy.ctrl')

  const copy = async (near: HTMLElement, value: string, done: ToastOptions, field?: HTMLInputElement | null) => {
    const copied = await copyText(value, near)
    if (copied) toast(done)
    else if (field) {
      field.focus()
      field.setSelectionRange(0, value.length)
      toast({ text: how })
    } else setManual({ title: near.textContent?.trim() || (near.getAttribute('aria-label') ?? ''), text: value })
    return copied
  }

  return { copy, manual: manual === null ? null : <ManualCopy {...manual} how={how} onClose={() => setManual(null)} /> }
}
