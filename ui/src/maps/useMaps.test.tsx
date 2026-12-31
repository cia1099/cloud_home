// @vitest-environment happy-dom
// The provider choice is the account's: it must not reach the next one, also not through an answer still on its way.
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { I18nContext } from '../i18n/useI18n'
import { SessionProvider } from '../session/SessionProvider'
import { useSession } from '../session/useSession'
import { i18n } from '../update/testSupport'
import { useMaps } from './useMaps'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const config = (id: 'google' | 'amap') =>
  new Response(JSON.stringify({ data: { providers: [{ id, key: 'k' }], effective_provider: id } }))

function Screen() {
  const maps = useMaps()
  return <p data-testid="maps">{maps.ready ? maps.providers.join() : 'asking'}</p>
}

/** The signed-in app shows a screen with maps; signed out, it does not. */
function App() {
  const { session, signOut, signIn } = useSession()
  if (session.phase === 'loading') return null
  if (session.phase !== 'authed') return <button onClick={() => void signIn({ identifier: 'b', password: 'p' })}>sign in</button>
  return (
    <>
      <button onClick={() => void signOut()}>sign out</button>
      <Screen />
    </>
  )
}

it.each(['before', 'after'])('the next account asks again; an old answer arriving %s the new one is dropped', async (order) => {
  const waiting: ((response: Response) => void)[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.endsWith('/maps/config')) return new Promise<Response>((resolve) => waiting.push(resolve))
      return new Response(JSON.stringify({ data: url.endsWith('/auth/login') ? { user: { id: 'b' } } : { id: 'a' } }))
    }),
  )
  render(
    <I18nContext value={i18n('en')}>
      <SessionProvider>
        <App />
      </SessionProvider>
    </I18nContext>,
  )
  const press = (name: string) => act(async () => screen.getByText(name).click())
  const answer = (i: number, id: 'google' | 'amap') => act(async () => waiting[i](config(id)))
  const shown = () => screen.getByTestId('maps').textContent

  await waitFor(() => expect(waiting).toHaveLength(1))
  await press('sign out')
  await press('sign in')
  await waitFor(() => expect(waiting).toHaveLength(2))
  if (order === 'before') {
    await answer(0, 'google')
    expect(shown()).toBe('asking')
    await answer(1, 'amap')
  } else {
    await answer(1, 'amap')
    await answer(0, 'google')
  }
  expect(shown()).toBe('amap')

  // A choice that was kept is forgotten at Sign Out too.
  await press('sign out')
  await press('sign in')
  expect(shown()).toBe('asking')
})
