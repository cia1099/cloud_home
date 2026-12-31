// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ApiError } from '../api/client'
import { LoadError } from '../components/StateView'
import { I18nProvider } from '../i18n/I18nProvider'

const answer = (status: number, code: string) => new Response(JSON.stringify({ error: { code, message: 'x' } }), { status })
const noDrive = async () => answer(503, 'DRIVE_UNAVAILABLE')
const gone = new ApiError(503, 'DRIVE_UNAVAILABLE', 'x')

let visibility: DocumentVisibilityState = 'visible'
const show = (state: DocumentVisibilityState) =>
  act(async () => {
    visibility = state
    document.dispatchEvent(new Event('visibilitychange'))
  })
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

beforeEach(() => {
  localStorage.setItem('lang', 'en')
  visibility = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
  vi.useFakeTimers()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function state(error: unknown) {
  const retry = vi.fn()
  const view = render(
    <I18nProvider>
      <LoadError error={error} onRetry={retry} />
    </I18nProvider>,
  )
  return { retry, view }
}

it('asks every 5 s while the drive is gone, also across a refused connection, and loads the page once it is back', async () => {
  const fetch = vi
    .fn()
    .mockImplementationOnce(noDrive)
    .mockImplementationOnce(async () => Promise.reject(new TypeError('refused')))
    .mockImplementation(async () => new Response(JSON.stringify({ data: { id: 'u' } })))
  vi.stubGlobal('fetch', fetch)
  const { retry } = state(gone)
  await pass(4999)
  expect(fetch).not.toHaveBeenCalled()
  await pass(1)
  await pass(5000)
  expect(retry).not.toHaveBeenCalled()
  await pass(5000)
  expect(retry).toHaveBeenCalledTimes(1)
  expect(fetch.mock.calls.map(([url]) => url)).toEqual(Array(3).fill('/api/v1/auth/me'))
  await pass(30_000)
  expect(fetch).toHaveBeenCalledTimes(3)
})

it('takes a 401 as an answer from a box that has its drive again (a public share page)', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => answer(401, 'UNAUTHORIZED')))
  const { retry } = state(gone)
  await pass(5000)
  expect(retry).toHaveBeenCalledTimes(1)
})

it('keeps Try Again', () => {
  const { retry } = state(gone)
  fireEvent.click(screen.getByRole('button', { name: 'Try Again' }))
  expect(retry).toHaveBeenCalledTimes(1)
})

it('asks nothing from a hidden tab, and at once when it is shown', async () => {
  const fetch = vi.fn(noDrive)
  vi.stubGlobal('fetch', fetch)
  visibility = 'hidden'
  state(gone)
  await pass(60_000)
  expect(fetch).not.toHaveBeenCalled()
  await show('visible')
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('stops when the state leaves the screen', async () => {
  const fetch = vi.fn(noDrive)
  vi.stubGlobal('fetch', fetch)
  const { view } = state(gone)
  view.unmount()
  await pass(60_000)
  expect(fetch).not.toHaveBeenCalled()
})

it.each([new ApiError(0, 'NETWORK', 'x'), new ApiError(500, 'INTERNAL', 'x')])('does not poll for %s', async (error) => {
  const fetch = vi.fn(noDrive)
  vi.stubGlobal('fetch', fetch)
  state(error)
  await pass(60_000)
  expect(fetch).not.toHaveBeenCalled()
})

it('moves a focus that was inside the state to the content when the state goes away', () => {
  const content = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'content', tabIndex: -1 }))
  const { view } = state(gone)
  screen.getByRole('button', { name: 'Try Again' }).focus()
  view.unmount()
  expect(document.activeElement).toBe(content)
  content.remove()
})

it('leaves a focus that was elsewhere where it is', () => {
  const content = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'content', tabIndex: -1 }))
  const elsewhere = document.body.appendChild(document.createElement('button'))
  const { view } = state(gone)
  elsewhere.focus()
  view.unmount()
  expect(document.activeElement).toBe(elsewhere)
  content.remove()
  elsewhere.remove()
})
