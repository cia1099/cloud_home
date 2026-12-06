import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { ToastContext, type ToastOptions } from './useToast'

const DURATION_MS = 4500
const ACTION_DURATION_MS = 7000

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastOptions | null>(null)

  const [held, setHeld] = useState(false)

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
      <div className="toast-region" role="status" aria-live="polite">
        {toast && (
          <div className="toast" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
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
                  toast.action?.run()
                }}
              >
                {toast.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </ToastContext>
  )
}
