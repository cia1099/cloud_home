// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Locale } from '../i18n/locale'
import { Providers } from '../update/testHarness'
import { makeHarness } from '../update/testSupport'
import { MediaPage } from './MediaPage'

// The live updates of the box are not part of this.
vi.mock('../sse/useEventStream', () => ({ useStreamEvent: () => undefined, useStreamStatus: () => 'open' }))

const mount = (locale: Locale) =>
  render(
    <MemoryRouter initialEntries={['/settings/media']}>
      <Providers harness={makeHarness()} locale={locale}>
        <MediaPage />
      </Providers>
    </MemoryRouter>,
  )

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Settings → Video and Audio (R-127)', () => {
  it.each([
    ['en', 'Video and Audio', 'Settings', 'Cloud Home'],
    ['zh-Hans', '视频与音频', '设置', 'Cloud Home'],
    ['zh-Hant', '影片與音訊', '設定', 'Cloud Home'],
  ] as const)('%s: its title, the focus on the heading and the way back', (locale, title, back, app) => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => undefined)))
    document.title = app
    const { unmount } = mount(locale)
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: title }))
    expect(document.title).toBe(`${title} – ${app}`)
    expect(screen.getByRole('link', { name: back }).getAttribute('href')).toBe('/settings')
    expect(screen.getByRole('status')).toBeTruthy()
    unmount()
    expect(document.title).toBe(app)
  })
})
