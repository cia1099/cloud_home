// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../i18n/I18nProvider'
import { SessionContext, type SessionApi } from '../session/useSession'
import { RegisterPage } from './RegisterPage'

const signUp = vi.fn(async () => 'pending_approval' as const)

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('lang', 'zh-Hant')
  signUp.mockClear()
})
afterEach(cleanup)

function register(number: string) {
  render(
    <I18nProvider>
      <MemoryRouter>
        <SessionContext value={{ session: { phase: 'anon', expired: false }, signUp } as unknown as SessionApi}>
          <RegisterPage />
        </SessionContext>
      </MemoryRouter>
    </I18nProvider>,
  )
  fireEvent.change(screen.getByRole('textbox', { name: '顯示名稱' }), { target: { value: 'Mei' } })
  fireEvent.click(screen.getByRole('button', { name: '手機號碼' }))
  fireEvent.change(screen.getByRole('textbox', { name: '手機號碼' }), { target: { value: number } })
  fireEvent.change(document.querySelector('input[type=password]') as HTMLInputElement, { target: { value: 'long enough' } })
  fireEvent.submit(document.querySelector('form') as HTMLFormElement)
}

it('registers a number written as at home, with the country in front of it', async () => {
  register('0912 345 678')
  await waitFor(() => expect(signUp).toHaveBeenCalledWith({ username: 'Mei', password: 'long enough', phone: '+886912345678' }))
})

it('says which country a wrong number does not fit, and asks nothing of the server', () => {
  register('0912 345')
  expect(screen.getByText(/臺灣/).textContent).toContain('號碼')
  expect(screen.getByRole('textbox', { name: '手機號碼' }).getAttribute('aria-invalid')).toBe('true')
  expect(signUp).not.toHaveBeenCalled()
})
