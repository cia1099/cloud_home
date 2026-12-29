/**
 * Whether a modal dialog is open. It owns the keyboard: a listener outside it (on the window, or on an element the dialog
 * is rendered in) leaves every key alone, or Esc would also let go of the selection the dialog acts on.
 */
export const modalOpen = (): boolean => document.querySelector('dialog[open]') !== null
