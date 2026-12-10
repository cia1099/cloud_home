import { createContext, useContext } from 'react'

export interface ToastOptions {
  text: string
  /** A second, smaller line (what did not work out). */
  detail?: string
  /** One optional button, for example Undo. */
  action?: { label: string; run: () => void }
}

export const ToastContext = createContext<((toast: ToastOptions) => void) | null>(null)

/** Shows one toast at a time: 4.5 s, or 7 s when it carries an action such as Undo; it waits while the pointer or focus is on it (design/app-spec.md sections 3 and 13.5). */
export function useToast(): (toast: ToastOptions) => void {
  const value = useContext(ToastContext)
  if (!value) throw new Error('useToast outside ToastProvider')
  return value
}
