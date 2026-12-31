// @vitest-environment happy-dom
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../i18n/I18nProvider'
import { DriveGate } from './DriveGate'
import { SessionProvider } from './SessionProvider'

const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
const noDrive = () => answer(503, { error: { code: 'DRIVE_UNAVAILABLE', message: 'x' } })

beforeEach(() => {
  localStorage.setItem('lang', 'en')
  vi.useFakeTimers()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

it('shows the missing drive alone, asks every 5 s, also across the restart, and goes on by itself', async () => {
  const fetch = vi
    .fn()
    .mockImplementationOnce(async () => noDrive())
    .mockImplementationOnce(async () => noDrive())
    // The box closes the waiting listener before the full server listens.
    .mockImplementationOnce(async () => Promise.reject(new TypeError('refused')))
    .mockImplementation(async () => answer(401, { error: { code: 'UNAUTHORIZED', message: 'x' } }))
  vi.stubGlobal('fetch', fetch)
  render(
    <I18nProvider>
      <SessionProvider>
        <DriveGate>
          <p>the page</p>
        </DriveGate>
      </SessionProvider>
    </I18nProvider>,
  )
  await pass(0)
  const waiting = () => screen.queryByRole('heading', { name: 'The drive is not connected' })
  expect(waiting()).toBeTruthy()
  expect(screen.queryByText('the page')).toBeNull()
  await pass(5000)
  expect(waiting()).toBeTruthy()
  await pass(5000)
  expect(waiting()).toBeTruthy()
  await pass(5000)
  expect(screen.getByText('the page')).toBeTruthy()
  // The fifth: once signed out, the box is also asked whether it has an account.
  expect(fetch).toHaveBeenCalledTimes(5)
})
