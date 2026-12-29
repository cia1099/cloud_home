// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../i18n/I18nProvider'
import { en } from '../i18n/messages/en'
import { ConfirmDialog } from './ConfirmDialog'

afterEach(cleanup)

it('starts on Cancel, so that Enter never destroys anything', () => {
  localStorage.setItem('lang', 'en')
  const confirm = vi.fn(async () => undefined)
  const close = vi.fn()
  render(
    <I18nProvider>
      <ConfirmDialog title="Empty Trash?" text="Gone for good." confirmLabel="Empty Trash" onConfirm={confirm} onClose={close} />
    </I18nProvider>,
  )
  expect(document.activeElement).toBe(screen.getByRole('button', { name: en['files.cancel'] }))
  fireEvent.click(document.activeElement as Element) // what Enter does on a focused button
  expect(close).toHaveBeenCalled()
  expect(confirm).not.toHaveBeenCalled()
})

it('stays open when the answer goes on by itself, and shows why it did not work', async () => {
  localStorage.setItem('lang', 'en')
  const close = vi.fn()
  const confirm = vi.fn(async () => false as const)
  render(
    <I18nProvider>
      <ConfirmDialog title="Unlink Google?" text="Sure?" confirmLabel="Unlink" error="It did not work." onConfirm={confirm} onClose={close} />
    </I18nProvider>,
  )
  const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Unlink', hidden: true })
  fireEvent.click(button)
  await waitFor(() => expect(button.disabled).toBe(false))
  expect(confirm).toHaveBeenCalledTimes(1)
  expect(close).not.toHaveBeenCalled()
  expect(screen.getByRole('alert', { hidden: true }).textContent).toBe('It did not work.')
})
