// @vitest-environment happy-dom
import { cleanup, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { Providers } from '../update/testHarness'
import { makeHarness } from '../update/testSupport'
import { usePageTitle } from './usePageTitle'

const wrapper = ({ children }: { children: ReactNode }) => <Providers harness={makeHarness()}>{children}</Providers>

afterEach(cleanup)

describe('window titles (R-127)', () => {
  it('names the window after the page, waits for a name, and gives the window back', () => {
    document.title = 'Cloud Home'
    const { rerender, unmount } = renderHook(({ title }: { title: string | null }) => usePageTitle(title), { wrapper, initialProps: { title: null as string | null } })
    expect(document.title).toBe('Cloud Home')
    rerender({ title: 'Kyoto' })
    expect(document.title).toBe('Kyoto – Cloud Home')
    rerender({ title: 'Sign in to Cloud Home' })
    expect(document.title).toBe('Sign in to Cloud Home')
    unmount()
    expect(document.title).toBe('Cloud Home')
  })
})
