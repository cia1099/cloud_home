import { useRef, type PointerEvent } from 'react'

/**
 * Pointer handlers for the host of a preview layer: `onClose` fires only when a press both started and ended on the host itself
 * (the dimmed backdrop), so a drag that started on the media, a control or the top bar never closes the layer
 * (design/app-spec.md 13.4).
 */
export function useBackdropClose(onClose: () => void) {
  const pressed = useRef(false)
  return {
    onPointerDown: (event: PointerEvent) => {
      pressed.current = event.target === event.currentTarget && event.isPrimary && event.button === 0
    },
    onPointerUp: (event: PointerEvent) => {
      const closing = pressed.current && event.target === event.currentTarget
      pressed.current = false
      if (closing) onClose()
    },
    onPointerCancel: () => {
      pressed.current = false
    },
  }
}
