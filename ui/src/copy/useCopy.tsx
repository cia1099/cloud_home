import { useEffect, useState, type ReactNode } from 'react'
import { useCoarse } from '../files/useCoarse'
import { useI18n } from '../i18n/useI18n'
import { isApple } from '../maps/directions'
import { useToast, type ToastOptions } from '../toast/useToast'
import { CopyField } from './CopyField'
import { copyText } from './copyText'
import { ManualCopy } from './ManualCopy'

interface Manual {
  text: string
  title: string
  done: ToastOptions
  onCopied?: () => void
  /** Where the text is shown: a field of the screen, under the pressed button's row, or a dialog of its own. */
  at: HTMLInputElement | 'below' | 'dialog'
  /** The person copied by hand: how to do it is no longer shown, but keeps its room. */
  used: boolean
  /** A new press selects the field again. */
  press: number
}

/**
 * Every copy button of the app: `copy` copies and shows `done`. When nothing can copy, the text is left selected and the
 * person is told how to copy it, in what the caller renders as `manual`: `at` is the field that already shows the text
 * (`manual` is then only the hint under it) or `'below'` inside a dialog (the field under the button's row); without
 * `at` a dialog opens. `onCopied` runs when the text is copied, by the app or by hand.
 */
export function useCopy(): {
  copy: (near: HTMLElement, text: string, done: ToastOptions, at?: HTMLInputElement | 'below' | null, onCopied?: () => void) => Promise<void>
  manual: ReactNode
} {
  const { t } = useI18n()
  const toast = useToast()
  const coarse = useCoarse()
  const [manual, setManual] = useState<Manual | null>(null)
  const how = t(coarse ? 'copy.touch' : isApple(navigator.userAgent) ? 'copy.cmd' : 'copy.ctrl')

  const succeeded = (done: ToastOptions, onCopied?: () => void) => {
    toast(done)
    onCopied?.()
  }
  const byHand = () => {
    if (!manual) return
    succeeded(manual.done, manual.onCopied)
    setManual({ ...manual, used: true })
  }

  // A field of the caller has no `onCopy` of ours.
  const field = manual && typeof manual.at !== 'string' ? manual.at : null
  useEffect(() => {
    if (!field) return
    field.addEventListener('copy', byHand)
    return () => field.removeEventListener('copy', byHand)
  })

  const copy = async (near: HTMLElement, text: string, done: ToastOptions, at?: HTMLInputElement | 'below' | null, onCopied?: () => void) => {
    if (await copyText(text, near)) {
      setManual(null)
      succeeded(done, onCopied)
      return
    }
    if (at && at !== 'below') {
      at.focus()
      at.setSelectionRange(0, text.length)
    }
    const title = near.textContent?.trim() || (near.getAttribute('aria-label') ?? '')
    setManual((was) => ({ text, title, done, onCopied, at: at ?? 'dialog', used: false, press: (was?.press ?? 0) + 1 }))
  }

  let shown: ReactNode = null
  if (manual?.at === 'dialog') shown = <ManualCopy key={manual.press} title={manual.title} text={manual.text} how={how} used={manual.used} onCopy={byHand} onClose={() => setManual(null)} />
  else if (manual?.at === 'below') shown = <CopyField key={manual.press} text={manual.text} how={how} used={manual.used} onCopy={byHand} />
  else if (manual) {
    shown = (
      <p className={manual.used ? 'hint used' : 'hint'} role="status">
        {how}
      </p>
    )
  }

  return { copy, manual: shown }
}
