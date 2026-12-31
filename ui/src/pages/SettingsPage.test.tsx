// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '../api/auth'
import type { Locale } from '../i18n/locale'
import { SessionContext, type SessionApi } from '../session/useSession'
import { ThemeContext } from '../theme/useTheme'
import { Providers } from '../update/testHarness'
import { makeHarness } from '../update/testSupport'
import { SettingsPage } from './SettingsPage'

// The live updates of the box are not part of this.
vi.mock('../sse/useEventStream', () => ({ useStreamEvent: () => undefined, useStreamStatus: () => 'open' }))

const user = (over: Partial<User> = {}): User => ({
  id: 'u1',
  username: 'Alice',
  email: 'alice@example.test',
  phone: null,
  has_password: true,
  identities: [{ provider: 'email', identifier: 'alice@example.test', verified: true, managed_by: null }] as User['identities'],
  approve_new_devices: false,
  chat_unlinked_by_admin: false,
  ...over,
})

const mount = (who: User, locale: Locale = 'en') =>
  render(
    <MemoryRouter initialEntries={['/settings']}>
      <Providers harness={makeHarness()} locale={locale}>
        <SessionContext value={{ session: { phase: 'authed', user: who } } as unknown as SessionApi /* a test double: only `session` is read */}>
          <ThemeContext value={{ appearance: 'auto', resolved: 'light', setAppearance: () => undefined }}>
            <SettingsPage />
          </ThemeContext>
        </SessionContext>
      </Providers>
    </MemoryRouter>,
  )

/** What a person reads from top to bottom: the group headings, and the rows that stand under none. */
const order = () =>
  [...document.querySelectorAll('.page .group-label, .page .cell-list > a.cell .lbl')].map((element) => element.textContent)

beforeEach(() => {
  // No answer arrives: the order does not depend on what the box says.
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => undefined)))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Settings, order of the page (R-127)', () => {
  it.each([
    ['en', ['Profile', 'Security', 'Chat Apps', 'Devices', 'Ways to sign in', 'Language', 'Appearance', 'Downloads', 'Photos', 'Video and Audio', 'Storage', 'System', 'System Update', 'Administration', 'Account']],
    ['zh-Hans', null],
    ['zh-Hant', null],
  ] as const)('%s: account things first, technical ones last', (locale, names) => {
    mount(user(), locale)
    if (names) expect(order()).toEqual([...names])
    else expect(order()).toHaveLength(15)
  })

  it('Chat Apps and Devices share one card, and Video and Audio is a row to its own page', () => {
    mount(user())
    const chat = screen.getByRole('link', { name: /Chat Apps/ })
    const devices = screen.getByRole('link', { name: 'Devices' })
    expect(chat.parentElement).toBe(devices.parentElement)
    expect(screen.getByRole('link', { name: 'Video and Audio' }).getAttribute('href')).toBe('/settings/media')
    expect(screen.queryByText('Formats ffmpeg understands')).toBeNull()
  })

  it('the password is the last row of Ways to Sign In, with or without one', () => {
    mount(user())
    const card = screen.getByText('Ways to sign in').parentElement!.querySelector('.cell-list')!
    expect(card.lastElementChild!.textContent).toBe('PasswordChange')
    cleanup()
    mount(user({ has_password: false }))
    const bare = screen.getByText('Ways to sign in').parentElement!.querySelector('.cell-list')!
    expect(bare.lastElementChild!.textContent).toBe('PasswordYou sign in without a password.Set')
    expect(screen.getByRole('button', { name: 'Set Password' })).toBeTruthy()
  })

  it('Video and Audio and Storage share one card, Storage on the phone only', () => {
    mount(user())
    const media = screen.getByRole('link', { name: 'Video and Audio' })
    const storage = screen.getByRole('link', { name: 'Storage' })
    expect(storage.parentElement).toBe(media.parentElement)
    expect(storage.className).toContain('phone-only')
  })

  it('says to keep an email or phone only while exactly one is set', () => {
    const note = 'Keep at least one email address or phone number.'
    mount(user())
    expect(screen.getByText(note)).toBeTruthy()
    cleanup()
    const identities = ['email', 'phone'].map((provider) => ({ provider, identifier: provider, verified: true, managed_by: null }))
    mount(user({ identities: identities as User['identities'] }))
    expect(screen.queryByText(note)).toBeNull()
    cleanup()
    mount(user({ identities: [] }))
    expect(screen.queryByText(note)).toBeNull()
  })
})
