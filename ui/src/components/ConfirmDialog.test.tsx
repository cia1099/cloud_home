// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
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
