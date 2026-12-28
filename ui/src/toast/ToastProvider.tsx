import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ToastContext, type ToastOptions } from './useToast'

const DURATION_MS = 4500
const ACTION_DURATION_MS = 7000

/**
 * A modal dialog is above everything and makes everything outside it inert, so the toast's live region lives in the
 * dialog that was opened last (in the body when there is none). As a popover it is in the top layer too: fixed to the
 * window, not clipped by the dialog. It is one node that moves, so a toast that is up is neither lost nor doubled.
 */
function useToastRegion(): HTMLElement {
  const [region] = useState(() => {
    const element = document.createElement('div')
    element.className = 'toast-region'
    element.setAttribute('role', 'status')
    element.setAttribute('aria-live', 'polite')
    element.setAttribute('popover', 'manual')
    return element
  })
  useLayoutEffect(() => {
    let dialogs: Element[] = []
    const place = () => {
      const open = [...document.querySelectorAll('dialog[open]')]
      // In the order they opened, which is not the order they stand in the page.
      dialogs = [...dialogs.filter((dialog) => open.includes(dialog)), ...open.filter((dialog) => !dialogs.includes(dialog))]
      const host = dialogs.at(-1) ?? document.body
      if (region.parentElement === host) return
      host.append(region)
      region.showPopover?.() // moving a popover closes it
    }
    place()
    const observer = new MutationObserver(place)
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] })
    return () => {
      observer.disconnect()
      region.remove()
    }
  }, [region])
  return region
}

/**
 * A toast's button goes away with its toast; the focus it took must not fall to the body, where the layer on top
 * hears no key. It goes back to where it was, else (a browser that does not focus a clicked button) to that layer.
 */
function giveBackFocus(region: HTMLElement, from: Element | null) {
  const active = document.activeElement
  if (active !== document.body && !region.contains(active)) return
  const layer = region.parentElement === document.body ? document.querySelector('[role="dialog"][aria-modal="true"]') : region.parentElement
  const back = from?.isConnected && from !== document.body && (!layer || layer.contains(from)) ? from : layer
  if (back instanceof HTMLElement) back.focus({ preventScroll: true })
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastOptions | null>(null)
  const region = useToastRegion()

  const [held, setHeld] = useState(false)

  /** What had the focus before it went to the toast. */
  const from = useRef<Element | null>(null)
  const remember = (element: EventTarget | null) => {
    if (element instanceof Element && !region.contains(element)) from.current = element
  }

  // A new toast starts its own countdown, even if the pointer was resting on the one it replaces.
  const show = useCallback((next: ToastOptions) => {
    setHeld(false)
    setToast(next)
  }, [])

  useEffect(() => {
    if (!toast || held) return
    const timer = window.setTimeout(() => setToast(null), toast.action ? ACTION_DURATION_MS : DURATION_MS)
    return () => window.clearTimeout(timer)
  }, [toast, held])

  return (
    <ToastContext value={show}>
      {children}
      {createPortal(
        toast && (
          <div className="toast" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onPointerDown={() => remember(document.activeElement)} onFocus={(event) => {
              remember(event.relatedTarget)
              setHeld(true)
            }} onBlur={() => setHeld(false)}>
            <span className="toast-text">
              {toast.text}
              {toast.detail && <span className="toast-detail">{toast.detail}</span>}
            </span>
            {toast.action && (
              <button
                type="button"
                className="toast-action"
                onClick={() => {
                  setHeld(false)
                  setToast(null)
                  giveBackFocus(region, from.current)
                  from.current = null
                  toast.action?.run()
                }}
              >
                {toast.action.label}
              </button>
            )}
          </div>
        ),
        region,
      )}
    </ToastContext>
  )
}
