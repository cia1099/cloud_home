// @vitest-environment happy-dom
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { setApiAccount } from '../api/client'
import { EventStreamProvider } from './EventStreamProvider'
import { useStreamEvent, useStreamStatus } from './useEventStream'

/** The stream as the browser runs it: it reconnects by itself, with whatever cookie the browser has then. */
class FakeSource {
  static CLOSED = 2
  static OPEN = 1
  static all: FakeSource[] = []
  readyState = 0
  onopen?: () => void
  onerror?: () => void
  private listeners = new Map<string, (event: { data: string }) => void>()
  constructor() {
    FakeSource.all.push(this)
  }
  addEventListener(name: string, listener: (event: { data: string }) => void) {
    this.listeners.set(name, listener)
  }
  close() {
    this.readyState = 2
  }
  open() {
    this.readyState = 1
    this.onopen?.()
  }
  drop() {
    this.readyState = 0
    this.onerror?.()
  }
  send(data: unknown) {
    this.listeners.get('files')?.({ data: JSON.stringify(data) })
  }
}

beforeEach(() => {
  vi.stubGlobal('EventSource', FakeSource)
  setApiAccount('account-a')
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  FakeSource.all = []
  setApiAccount('nobody')
  setApiAccount(null)
  vi.unstubAllGlobals()
})

it('shows nothing of a new connection before the box confirmed the account, and closes when it is another', async () => {
  let answer: (response: Response) => void = () => undefined
  const fetch = vi.fn((_url: string, _init?: RequestInit) => new Promise<Response>((resolve) => (answer = resolve)))
  vi.stubGlobal('fetch', fetch)
  const seen = vi.fn()
  function Listen() {
    useStreamEvent('files', seen)
    return null
  }
  render(
    <EventStreamProvider>
      <Listen />
    </EventStreamProvider>,
  )
  const stream = FakeSource.all[0]

  stream.open()
  stream.send('mine')
  expect(seen).not.toHaveBeenCalled()
  expect(new Headers(fetch.mock.calls[0][1]?.headers).get('X-Account-Id')).toBe('account-a')
  await act(async () => answer(new Response(JSON.stringify({ data: { id: 'account-a' } }))))
  expect(seen.mock.calls).toEqual([['mine']])

  // Cut off; meanwhile another account signed in.
  stream.drop()
  stream.open()
  stream.send('theirs')
  await act(async () => answer(new Response(JSON.stringify({ error: { code: 'ACCOUNT_CHANGED', message: 'x' } }), { status: 409 })))
  expect(seen).toHaveBeenCalledTimes(1)
  expect(stream.readyState).toBe(FakeSource.CLOSED)
  expect(FakeSource.all).toHaveLength(1)
})

/** Renders one listener; the box answers every account check with `answer`. */
function listen(answer: () => Response = () => new Response(JSON.stringify({ data: { id: 'account-a' } }))) {
  let visibility: DocumentVisibilityState = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
  const fetch = vi.fn(async () => answer())
  vi.stubGlobal('fetch', fetch)
  const seen = vi.fn()
  function Listen() {
    useStreamEvent('files', seen)
    return <output>{useStreamStatus()}</output>
  }
  const view = render(
    <EventStreamProvider>
      <Listen />
    </EventStreamProvider>,
  )
  const show = (state: DocumentVisibilityState) =>
    act(async () => {
      visibility = state
      document.dispatchEvent(new Event('visibilitychange'))
    })
  return { seen, show, status: () => view.container.textContent }
}

it('holds no connection while hidden, and tells the listeners to load again once a new one is confirmed', async () => {
  const { seen, show, status } = listen()
  await act(async () => FakeSource.all[0].open())
  expect(seen).not.toHaveBeenCalled()

  await show('hidden')
  expect(FakeSource.all[0].readyState).toBe(FakeSource.CLOSED)
  expect(FakeSource.all).toHaveLength(1)
  expect(status()).toBe('connecting')

  await show('visible')
  expect(FakeSource.all).toHaveLength(2)
  expect(seen).not.toHaveBeenCalled()
  await act(async () => FakeSource.all[1].open())
  expect(seen.mock.calls).toEqual([[undefined]])
  expect(status()).toBe('open')

  // Once: the browser reconnecting on its own says nothing.
  await act(async () => FakeSource.all[1].open())
  expect(seen).toHaveBeenCalledTimes(1)
})

it('opens none for a tab that starts hidden until it is shown', async () => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  vi.stubGlobal('fetch', vi.fn())
  render(
    <EventStreamProvider>
      <p>page</p>
    </EventStreamProvider>,
  )
  expect(FakeSource.all).toHaveLength(0)
})

it('keeps the account guard on the connection of a tab shown again, and opens no other after that', async () => {
  let account = 'account-a'
  const { seen, show } = listen(() =>
    account === 'account-a'
      ? new Response(JSON.stringify({ data: { id: account } }))
      : new Response(JSON.stringify({ error: { code: 'ACCOUNT_CHANGED', message: 'x' } }), { status: 409 }),
  )
  await act(async () => FakeSource.all[0].open())
  await show('hidden')
  account = 'account-b'
  await show('visible')
  await act(async () => FakeSource.all[1].open())
  expect(seen).not.toHaveBeenCalled()
  expect(FakeSource.all[1].readyState).toBe(FakeSource.CLOSED)
  await show('hidden')
  await show('visible')
  expect(FakeSource.all).toHaveLength(2)
})
