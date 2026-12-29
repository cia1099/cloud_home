import { useLayoutEffect, type KeyboardEvent, type ReactNode } from 'react'
import { useFloating, type Anchor } from './floating'
import { Icon, type IconName } from './Icon'

export interface MenuItem {
  label: string
  icon?: IconName
  onSelect: () => void
  danger?: boolean
  /** Shows a check mark (sort menu, view menu). */
  checked?: boolean
  /** Draws a separator above this item. */
  separated?: boolean
  disabled?: boolean
}

/** A row with its own controls (the folder colour swatches); it handles its own keys and does not close the menu. `label` is its React key. */
export interface MenuCustom {
  label: string
  custom: ReactNode
  separated?: boolean
}

/** What arrow keys stop on: every button, but of a radio group only the one in the tab order. */
const STOPS = 'button:not([role=radio]):not(:disabled), [role=radio][tabindex="0"]'

/** Popover menu next to its button or point: arrows, Home/End, Esc, click outside, focus returns to the opener. */
export function Menu({ anchor, items, label, onClose }: { anchor: Anchor; items: (MenuItem | MenuCustom)[]; label: string; onClose: () => void }) {
  const ref = useFloating(anchor, onClose)

  // A layout effect: the focus is back on the opener before a dialog that a row opened records where it came from.
  useLayoutEffect(() => {
    // The anchor is the opener when it is the button: WebKit does not focus a button on click.
    const focused = anchor instanceof HTMLElement ? anchor : document.activeElement
    const opener = focused instanceof HTMLElement ? focused : null
    // With no enabled row the menu itself takes the focus, so that it has the keys.
    ;(ref.current?.querySelector<HTMLElement>(STOPS) ?? ref.current)?.focus({ preventScroll: true })
    // Esc closes the menu and nothing under it, wherever the focus is: heard first, on the way down.
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      onClose()
    }
    document.addEventListener('keydown', escape, true)
    const outside = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) onClose()
    }
    document.addEventListener('pointerdown', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape, true)
      opener?.focus({ preventScroll: true })
    }
  }, [anchor, onClose, ref])

  const onKeyDown = (event: KeyboardEvent) => {
    const buttons = [...(ref.current?.querySelectorAll<HTMLElement>(STOPS) ?? [])]
    const at = buttons.indexOf(document.activeElement as HTMLElement)
    const move = (index: number) => {
      event.preventDefault()
      buttons[(index + buttons.length) % buttons.length]?.focus()
    }
    if (event.key === 'ArrowDown') move(at + 1)
    else if (event.key === 'ArrowUp') move(at - 1)
    else if (event.key === 'Home') move(0)
    else if (event.key === 'End') move(buttons.length - 1)
    else if (event.key === 'Tab') onClose()
  }

  return (
    <div ref={ref} popover="manual" className="floating menu" role="menu" tabIndex={-1} aria-label={label} onKeyDown={onKeyDown}>
      {items.map((item) => (
        <div key={item.label} role="none">
          {item.separated && <hr />}
          {'custom' in item ? (
            item.custom
          ) : (
            <button
              type="button"
              role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
              aria-checked={item.checked}
              className={item.danger ? 'dng' : undefined}
              disabled={item.disabled}
              onClick={() => {
                onClose()
                item.onSelect()
              }}
            >
              {item.icon ? <Icon name={item.icon} size={18} /> : <span className="menu-gap" />}
              <span className="menu-label">{item.label}</span>
              {item.checked && <Icon name="check" size={16} className="menu-check" />}
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
