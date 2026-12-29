// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AdminApi } from '../update/useAdmin'
import { Providers } from '../update/testHarness'
import { makeHarness } from '../update/testSupport'
import { AdminPage } from './AdminPage'

afterEach(cleanup)

const show = (access: AdminApi['access'], locale: 'en' | 'zh-Hans' | 'zh-Hant' = 'en') => {
  const harness = makeHarness({ admin: { access } })
  render(
    <Providers harness={harness} locale={locale}>
      <MemoryRouter>
        <AdminPage />
      </MemoryRouter>
    </Providers>,
  )
  return harness
}

describe('Administration when the box refuses the caller', () => {
  it('says the connection is not on the home network, prints the address it saw, and links the Setup guide', () => {
    const harness = show({ state: 'remote', clientIp: '203.0.113.24' })
    expect(screen.getByRole('heading', { name: 'Administration isn’t available from here' })).toBeTruthy()
    expect(screen.getByText('Cloud Home sees this connection as 203.0.113.24.')).toBeTruthy()
    const help = screen.getByRole('link', { name: /Open Setup Help/ })
    expect(help.getAttribute('href')).toBe('https://report.cia1099.cloudns.ch/setup/install/')
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }))
    expect(harness.admin.recheck).toHaveBeenCalled()
    expect(screen.queryByText('Couldn’t load the members')).toBeNull()
  })

  it('says no administrator password is set, with the line to add', () => {
    show({ state: 'disabled' })
    expect(screen.getByRole('heading', { name: 'Administration is turned off' })).toBeTruthy()
    expect(screen.getByText('ADMIN_PASSWORD=…')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Open Setup Help/ })).toBeTruthy()
  })

  it('asks for the password when it is needed, and unlocks with it', async () => {
    const harness = show({ state: 'locked' })
    fireEvent.change(screen.getByLabelText('Administrator Password'), { target: { value: 'hunter2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }))
    await vi.waitFor(() => expect(harness.admin.unlock).toHaveBeenCalledWith('hunter2'))
  })

  it.each([
    ['zh-Hans', '无法在此处使用管理功能', '管理功能已关闭'],
    ['zh-Hant', '無法從這裡使用管理功能', '管理功能已關閉'],
  ] as const)('reads in %s', (locale, remote, off) => {
    show({ state: 'remote', clientIp: null }, locale)
    expect(screen.getByRole('heading', { name: remote })).toBeTruthy()
    cleanup()
    show({ state: 'disabled' }, locale)
    expect(screen.getByRole('heading', { name: off })).toBeTruthy()
  })
})
