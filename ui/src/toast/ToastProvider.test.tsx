// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from './ToastProvider'
import { useToast } from './useToast'

const run = vi.fn()

/** A viewer on top, as the Photos lightbox is: its keys are heard only while the focus is inside it. */
function Viewer() {
  const toast = useToast()
  return (
    <div role="dialog" aria-modal="true" aria-label="viewer" tabIndex={-1}>
      <button type="button" onClick={() => toast({ text: 'Moved to Trash', action: { label: 'Undo', run } })}>
        Trash
      </button>
    </div>
  )
}

const open = () => {
  render(
    <ToastProvider>
      <Viewer />
    </ToastProvider>,
  )
  const trash = screen.getByRole('button', { name: 'Trash' })
  fireEvent.click(trash)
  return { trash, undo: screen.getByText('Undo'), viewer: screen.getByRole('dialog', { name: 'viewer' }) }
}
const focus = (element: HTMLElement) => act(() => element.focus())

afterEach(() => {
  cleanup()
  run.mockClear()
})

describe('the focus after a toast button', () => {
  it('goes back to where it was before the toast', () => {
    const { trash, undo } = open()
    focus(trash)
    focus(undo)
    fireEvent.click(undo)
    expect(run).toHaveBeenCalled()
    expect(document.activeElement).toBe(trash)
  })

  it('goes to the layer on top when the browser left it on the body', () => {
    const { undo, viewer } = open()
    fireEvent.click(undo) // as Safari, which does not focus a clicked button
    expect(document.activeElement).toBe(viewer)
  })
})
