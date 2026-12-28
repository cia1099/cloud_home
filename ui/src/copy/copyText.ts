/**
 * Puts `text` on the clipboard and says whether it worked. The Clipboard API exists on HTTPS and localhost only, so on the
 * box's plain-http home address (and when the browser refuses) a temporary selected field and the copy command do it.
 * `near` is the control that was pressed: the field goes into its modal dialog, because everything outside one is inert.
 */
export async function copyText(text: string, near: HTMLElement): Promise<boolean> {
  // `navigator.clipboard` is missing on plain http, whatever the DOM types say.
  const clipboard = navigator.clipboard as Clipboard | undefined
  if (clipboard) {
    try {
      await clipboard.writeText(text)
      return true
    } catch {
      // Refused: the press may still count for the copy command below.
    }
  }
  return copyFromField(text, near)
}

function copyFromField(text: string, near: HTMLElement): boolean {
  const focused = document.activeElement instanceof HTMLElement ? document.activeElement : null
  const field = document.createElement('textarea')
  field.value = text
  field.readOnly = true // no phone keyboard
  field.tabIndex = -1
  field.className = 'copy-temp'
  const host = (near.isConnected && near.closest<HTMLElement>('dialog, [aria-modal="true"]')) || document.body
  host.append(field)
  let copied: boolean
  try {
    field.focus({ preventScroll: true })
    field.select()
    field.setSelectionRange(0, text.length) // iOS ignores select() on a read-only field
    copied = document.execCommand('copy')
  } catch {
    copied = false
  }
  field.remove()
  focused?.focus({ preventScroll: true })
  return copied
}
