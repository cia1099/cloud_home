// @vitest-environment happy-dom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SessionProvider } from './SessionProvider'
import { useSession } from './useSession'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function Probe() {
  const { session, signOut } = useSession()
  return <p onClick={() => void signOut()}>{session.phase === 'anon' ? `anon ${session.firstAccount}` : session.phase}</p>
}

/** `/auth/me` refuses; `/health` answers as given, or not at all. */
function start(health: () => Promise<Response>) {
  const fetch = vi.fn(async (url: string) => (url.endsWith('/health') ? health() : new Response(JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'x' } }), { status: 401 })))
  vi.stubGlobal('fetch', fetch)
  render(
    <SessionProvider>
      <Probe />
    </SessionProvider>,
  )
  return fetch
}

it('stays loading until the box has also said whether it has an account', async () => {
  let answer: (response: Response) => void = () => undefined
  const fetch = start(() => new Promise((resolve) => (answer = resolve)))
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
  expect(screen.getByText('loading')).toBeTruthy()
  answer(new Response(JSON.stringify({ status: 'ok', needs_first_account: true })))
  expect(await screen.findByText('anon true')).toBeTruthy()
})

it.each([
  ['no field', async () => new Response(JSON.stringify({ status: 'ok' }))],
  ['an error', async () => new Response('', { status: 500 })],
  ['no answer', async (): Promise<Response> => Promise.reject(new TypeError('refused'))],
])('never guesses a welcome: %s', async (_, health) => {
  start(health)
  expect(await screen.findByText('anon false')).toBeTruthy()
})

it('after another account signed in, reloads to sign-in and does not take that account over', async () => {
  const replace = vi.spyOn(window.location, 'replace').mockImplementation(() => undefined)
  const changed = vi.fn(async () => new Response(JSON.stringify({ error: { code: 'ACCOUNT_CHANGED', message: 'x' } }), { status: 409 }))
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: { id: 'a' } }))))
  render(
    <SessionProvider>
      <Probe />
    </SessionProvider>,
  )
  await screen.findByText('authed')
  vi.stubGlobal('fetch', changed)
  // Sign Out from this stale tab gets the same answer, ends nobody's session and leads to the same place.
  await act(async () => screen.getByText('authed').click())
  expect(replace).toHaveBeenCalledWith('/signin')
  expect(screen.getByText('authed')).toBeTruthy()

  // The page after the reload.
  cleanup()
  changed.mockClear()
  render(
    <SessionProvider>
      <Probe />
    </SessionProvider>,
  )
  expect(await screen.findByText('anon false')).toBeTruthy()
  expect(changed).not.toHaveBeenCalled()
  replace.mockRestore()
})
