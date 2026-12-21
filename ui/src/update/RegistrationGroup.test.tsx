// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RegistrationMode } from '../api/admin'
import { RegistrationGroup } from './RegistrationGroup'
import { Providers } from './testHarness'
import { makeHarness } from './testSupport'

let fetchMock: ReturnType<typeof vi.fn>
let stored: RegistrationMode
let failWith: { status: number; code: string } | null

beforeEach(() => {
  stored = 'approval'
  failWith = null
  fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'PUT') {
      if (failWith) return new Response(JSON.stringify({ error: { code: failWith.code, message: 'x' } }), { status: failWith.status })
      stored = (JSON.parse(init.body as string) as { mode: RegistrationMode }).mode
    }
    return new Response(JSON.stringify({ data: { mode: stored } }), { status: 200 })
  })
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const puts = () => fetchMock.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === 'PUT').map(([, init]) => JSON.parse((init as RequestInit).body as string) as unknown)

const open = async (locale: 'en' | 'zh-Hans' | 'zh-Hant' = 'en', online = true) => {
  const harness = makeHarness()
  render(
    <Providers harness={harness} locale={locale}>
      <RegistrationGroup password="pw" online={online} />
    </Providers>,
  )
  await screen.findByRole('radiogroup')
  return harness
}

describe('registration switch', () => {
  it('loads the stored mode with the admin password and checks it; no notice unless open', async () => {
    await open()
    expect((fetchMock.mock.calls[0][1] as RequestInit).headers).toMatchObject({ 'X-Admin-Password': 'pw' })
    expect(screen.getByRole('radio', { name: /Needs Approval/ }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('radio', { name: /Open/ }).getAttribute('aria-checked')).toBe('false')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('shows nothing until the mode is known', () => {
    render(
      <Providers harness={makeHarness()} locale="en">
        <RegistrationGroup password="pw" online />
      </Providers>,
    )
    expect(screen.queryByRole('radiogroup')).toBeNull()
  })

  it('switches at once, moves the check, and offers Undo in the toast; Undo puts the old mode back', async () => {
    const harness = await open()
    fireEvent.click(screen.getByRole('radio', { name: /Open/ }))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Open Registration' }))
    await waitFor(() => expect(screen.getByRole('radio', { name: /Open/ }).getAttribute('aria-checked')).toBe('true'))
    expect(puts()).toEqual([{ mode: 'open' }])
    expect(screen.getByRole('status').textContent).toContain('Registration is open')
    expect(harness.toasts[0].text).toBe('New accounts: Open')
    await act(async () => harness.toasts[0].action?.run())
    await waitFor(() => expect(screen.getByRole('radio', { name: /Needs Approval/ }).getAttribute('aria-checked')).toBe('true'))
    expect(puts()).toEqual([{ mode: 'open' }, { mode: 'approval' }])
    expect(harness.toasts).toHaveLength(1)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('asks before opening: Cancel and Esc send nothing and keep the selection; approval and closed ask nothing', async () => {
    await open()
    const openRow = screen.getByRole('radio', { name: /Open/ })
    fireEvent.click(openRow)
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog.textContent).toContain('without your approval')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    fireEvent.click(openRow)
    fireEvent(await screen.findByRole('alertdialog'), new Event('cancel', { cancelable: true }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(puts()).toEqual([])
    expect(screen.getByRole('radio', { name: /Needs Approval/ }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('radio', { name: /Closed/ }))
    await waitFor(() => expect(puts()).toEqual([{ mode: 'closed' }]))
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('keeps the old choice and says so when the change fails', async () => {
    await open()
    failWith = { status: 500, code: 'INTERNAL' }
    fireEvent.click(screen.getByRole('radio', { name: /Closed/ }))
    expect((await screen.findByRole('alert')).textContent).toBe('Couldn’t change this. Nothing was changed. Try again.')
    expect(screen.getByRole('radio', { name: /Needs Approval/ }).getAttribute('aria-checked')).toBe('true')
  })

  it('treats a 422 INVALID_BODY like any failed change', async () => {
    const harness = await open()
    failWith = { status: 422, code: 'INVALID_BODY' }
    fireEvent.click(screen.getByRole('radio', { name: /Closed/ }))
    await screen.findByRole('alert')
    expect(screen.getByRole('radio', { name: /Closed/ }).getAttribute('aria-checked')).toBe('false')
    expect(harness.toasts).toHaveLength(0)
  })

  it('moves with the arrow keys (roving tabindex) and disables the rows offline', async () => {
    await open()
    const approval = screen.getByRole('radio', { name: /Needs Approval/ })
    expect(approval.getAttribute('tabindex')).toBe('0')
    expect(screen.getByRole('radio', { name: /Closed/ }).getAttribute('tabindex')).toBe('-1')
    fireEvent.keyDown(approval, { key: 'ArrowDown' })
    await waitFor(() => expect(screen.getByRole('radio', { name: /Closed/ }).getAttribute('aria-checked')).toBe('true'))
    expect(puts()).toEqual([{ mode: 'closed' }])
    cleanup()
    await open('en', false)
    expect((screen.getByRole('radio', { name: /Closed/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it.each([
    ['en', 'New Accounts', 'Needs Approval'],
    ['zh-Hans', '新账户', '需要批准'],
    ['zh-Hant', '新帳號', '需要核准'],
  ] as const)('reads in %s', async (locale, title, approval) => {
    await open(locale)
    expect(screen.getByRole('radiogroup', { name: title })).toBeTruthy()
    expect(screen.getByRole('radio', { name: new RegExp(approval) })).toBeTruthy()
  })
})
