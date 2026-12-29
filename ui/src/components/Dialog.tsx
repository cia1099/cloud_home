import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'

/** Modal dialog on the native `<dialog>` element (on a phone a bottom sheet unless it is an `alert`): focus trap, Esc and focus return come from the browser. */
export function Dialog({ title, onClose, alert = false, wide = false, children }: { title: string; onClose: () => void; alert?: boolean; wide?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  // A layout effect: its cleanup closes the dialog while it is still in the page. Only then does the browser give the focus back to the opener.
  useLayoutEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return (
    <dialog
      ref={ref}
      className={wide ? 'dialog wide' : 'dialog'}
      role={alert ? 'alertdialog' : undefined}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <h2 id={titleId}>{title}</h2>
      {children}
    </dialog>
  )
}
