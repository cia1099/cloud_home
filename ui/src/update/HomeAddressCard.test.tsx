// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BoxAddress } from '../api/address'
import { Providers } from './testHarness'
import { RefusedState } from './RefusedState'
import { makeHarness } from './testSupport'
import type { AdminAccess } from './useAdmin'

const ADDRESS: BoxAddress = { hostname: 'home-box', port: 8080, lan_ips: ['192.168.1.23', '10.0.0.5'], mdns_name: 'home-box.local' }
let address: BoxAddress | null
let writeText: ReturnType<typeof vi.fn>

beforeEach(() => {
  address = ADDRESS
  writeText = vi.fn(async () => undefined)
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => (address ? new Response(JSON.stringify({ data: address }), { status: 200 }) : new Response(JSON.stringify({ error: { code: 'INTERNAL', message: 'x' } }), { status: 500 }))),
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

type Refused = Extract<AdminAccess, { state: 'disabled' | 'remote' }>
const open = (access: Refused, locale: 'en' | 'zh-Hans' | 'zh-Hant' = 'en') => {
  const harness = makeHarness()
  render(
    <Providers harness={harness} locale={locale}>
      <RefusedState access={access} onRetry={() => undefined} />
    </Providers>,
  )
  return harness
}

/** The address element holds the address as one text; its two parts keep the name on one line. */
const addressText = (url: string) => (_: string, el: Element | null) => el?.tagName === 'CODE' && el.textContent === url

describe('refused Administration with the home address', () => {
  it('not at home: shows the connection, the card, the QR of the main address and Setup Help', async () => {
    open({ state: 'remote', clientIp: '203.0.113.24' })
    expect(screen.getByText('Administration isn’t available from here')).toBeTruthy()
    expect(screen.getByText('Cloud Home sees this connection as 203.0.113.24.')).toBeTruthy()
    await screen.findByText('At home, open this address')
    expect(screen.getByText(addressText('http://home-box.local:8080'))).toBeTruthy()
    expect(screen.getByText(addressText('http://192.168.1.23:8080'))).toBeTruthy()
    expect(screen.queryByText(/10\.0\.0\.5/)).toBeNull()
    expect(screen.getByRole('img', { name: /QR code for the home address/ }).querySelector('path')?.getAttribute('d')).toBeTruthy()
    expect(screen.getByText(/does not count as home/)).toBeTruthy()
    const help = screen.getByRole('link', { name: /Open Setup Help/ })
    expect(help.getAttribute('href')).toBe('https://report.cia1099.cloudns.ch/setup/install/')
    expect(help.getAttribute('target')).toBe('_blank')
    expect(help.getAttribute('rel')).toContain('noopener')
  })

  it('no administrator password: the env line and the same card, without blaming the network', async () => {
    open({ state: 'disabled' })
    expect(screen.getByText('Administration is turned off')).toBeTruthy()
    expect(screen.getByText('ADMIN_PASSWORD=…')).toBeTruthy()
    await screen.findByText(addressText('http://home-box.local:8080'))
    expect(screen.queryByText(/sees this connection/)).toBeNull()
  })

  it('hides the IP line when the box has no LAN address', async () => {
    address = { ...ADDRESS, lan_ips: [] }
    open({ state: 'disabled' })
    await screen.findByText(addressText('http://home-box.local:8080'))
    expect(screen.queryByText('If that doesn’t open, use')).toBeNull()
  })

  it('copies each address', async () => {
    const harness = open({ state: 'disabled' })
    await screen.findByText(addressText('http://home-box.local:8080'))
    const copies = screen.getAllByRole('button', { name: 'Copy' })
    fireEvent.click(copies[1])
    fireEvent.click(copies[2])
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2))
    expect(writeText).toHaveBeenCalledWith('http://home-box.local:8080')
    expect(writeText).toHaveBeenCalledWith('http://192.168.1.23:8080')
    expect(harness.toasts.map((toast) => toast.text)).toEqual(['Copied', 'Copied'])
  })

  it('without an address the page shows no card and keeps Setup Help', async () => {
    address = null
    open({ state: 'remote', clientIp: null })
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(screen.queryByText('At home, open this address')).toBeNull()
    expect(screen.getByRole('link', { name: /Open Setup Help/ })).toBeTruthy()
  })

  it.each([
    ['zh-Hans', '在家里，请打开这个地址'],
    ['zh-Hant', '在家裡，請開啟這個位址'],
  ] as const)('is localized in %s', async (locale, title) => {
    open({ state: 'disabled' }, locale)
    await screen.findByText(title)
  })
})
