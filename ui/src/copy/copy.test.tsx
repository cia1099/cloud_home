// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Dialog } from '../components/Dialog'
import { I18nProvider } from '../i18n/I18nProvider'
import { ShareDialog } from '../shares/ShareDialog'
import { ToastProvider } from '../toast/ToastProvider'
import { useToast } from '../toast/useToast'
import { useCopy } from './useCopy'

const LINK = 'http://box.test/s/example'

/** What the copy command saw: the selected text, the element it sat in, and whether it had the focus. */
let copied: { text: string; host: string; focused: boolean }[]
let commandWorks: boolean

function clipboard(writeText: ((text: string) => Promise<void>) | undefined) {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: writeText ? { writeText } : undefined })
}

beforeEach(() => {
  copied = []
  commandWorks = true
  localStorage.clear()
  localStorage.setItem('lang', 'en')
  document.execCommand = vi.fn(() => {
    const field = document.querySelector<HTMLTextAreaElement>('textarea.copy-temp')
    if (field) copied.push({ text: field.value.slice(field.selectionStart, field.selectionEnd), host: field.parentElement?.tagName ?? '', focused: document.activeElement === field })
    return commandWorks
  })
  clipboard(undefined)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function Button() {
  const { copy, manual } = useCopy()
  return (
    <>
      <button type="button" onClick={(event) => void copy(event.currentTarget, LINK, { text: 'Link copied' })}>
        go
      </button>
      {manual}
    </>
  )
}

const show = (children = <Button />) =>
  render(
    <I18nProvider>
      <ToastProvider>{children}</ToastProvider>
    </I18nProvider>,
  )

const press = () => {
  const button = screen.getByRole('button', { name: 'go' })
  button.focus()
  fireEvent.click(button)
  return button
}
const toasts = () => [...document.querySelectorAll('.toast')]

describe('copy', () => {
  it('uses the Clipboard API when it is there', async () => {
    const writeText = vi.fn(async () => undefined)
    clipboard(writeText)
    show()
    press()
    expect(await screen.findByText('Link copied')).toBeTruthy()
    expect(writeText).toHaveBeenCalledWith(LINK)
    expect(document.execCommand).not.toHaveBeenCalled()
  })

  it.each([
    ['missing', undefined],
    ['refused', async () => Promise.reject(new DOMException('no', 'NotAllowedError'))],
  ])('selects a temporary field when the Clipboard API is %s, and gives the focus back', async (_, writeText) => {
    clipboard(writeText)
    show()
    const button = press()
    expect(await screen.findByText('Link copied')).toBeTruthy()
    expect(copied).toEqual([{ text: LINK, host: 'BODY', focused: true }])
    expect(document.querySelector('.copy-temp')).toBeNull()
    expect(document.activeElement).toBe(button)
  })

  it('puts the field inside the open modal dialog', async () => {
    show(
      <Dialog title="d" onClose={() => undefined}>
        <Button />
      </Dialog>,
    )
    press()
    await screen.findByText('Link copied')
    expect(copied[0]).toEqual({ text: LINK, host: 'DIALOG', focused: true })
  })

  it.each([
    ['en', 'Press Ctrl+C to copy', 'Link to copy', 'X11; Linux'],
    ['zh-Hans', '按 Cmd+C 复制', '要复制的链接', 'Macintosh'],
    ['zh-Hant', '按 Cmd+C 複製', '要複製的連結', 'Macintosh'],
  ])('shows the text selected, in a dialog titled like the button, and how to copy it (%s)', async (locale, how, name, agent) => {
    localStorage.setItem('lang', locale)
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(agent)
    commandWorks = false
    show()
    press()
    const dialog = await screen.findByRole('dialog', { name: 'go' })
    expect(dialog.textContent).toContain(how)
    const field = within(dialog).getByRole('textbox', { name }) as HTMLInputElement
    expect(field.value).toBe(LINK)
    await waitFor(() => expect([field.selectionStart, field.selectionEnd]).toEqual([0, LINK.length]))
    expect(toasts()).toEqual([])
  })

  it('tells a phone to press and hold', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }))
    commandWorks = false
    show()
    press()
    expect((await screen.findByRole('dialog')).textContent).toContain('Press and hold the text to copy it')
  })

  it('keeps the keys of the manual dialog away from the viewer around it', async () => {
    commandWorks = false
    const keys = vi.fn()
    show(
      <div onKeyDown={keys}>
        <Button />
      </div>,
    )
    press()
    fireEvent.keyDown(within(await screen.findByRole('dialog')).getByRole('textbox'), { key: 'Backspace' })
    expect(keys).not.toHaveBeenCalled()
  })

  it('selects the link of the Share dialog when it cannot copy it', async () => {
    commandWorks = false
    vi.stubGlobal('fetch', vi.fn(async (input: string) => new Response(JSON.stringify({ data: input.endsWith('/shares') ? { token: 'example', recipients: [] } : { items: [] } }))))
    show(<ShareDialog item={{ id: 'x', name: 'a.txt', file_type: 'file' }} onClose={() => undefined} />)
    fireEvent.click(screen.getByRole('button', { name: 'Create Link' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Copy Link' }))
    const field = screen.getByRole('textbox') as HTMLInputElement
    expect(await screen.findByText(/Press (Cmd|Ctrl)\+C to copy/)).toBeTruthy()
    expect(document.activeElement).toBe(field)
    expect(field.selectionEnd).toBe(field.value.length)
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
  })
})

function Page() {
  const toast = useToast()
  const [open, setOpen] = useState<string[]>([])
  const say = () => toast({ text: 'Saved', action: { label: 'Undo', run: () => undefined } })
  return (
    <>
      <button type="button" onClick={say}>
        say
      </button>
      <button type="button" onClick={() => setOpen(['first'])}>
        open
      </button>
      {open.map((name) => (
        <Dialog key={name} title={name} onClose={() => setOpen([])}>
          <button type="button" onClick={() => setOpen(['first', 'second'])}>
            more
          </button>
          <button type="button" onClick={() => setOpen([])}>
            shut
          </button>
        </Dialog>
      ))}
    </>
  )
}

describe('the toast and modal dialogs', () => {
  const region = () => document.querySelector('.toast-region') as HTMLElement
  const host = () => region().parentElement?.querySelector('h2')?.textContent ?? 'body'
  const click = async (name: string) => {
    await act(async () => void fireEvent.click(screen.getAllByRole('button', { name }).at(-1) as HTMLElement))
  }

  it('lives in the dialog opened last, keeping the one toast that is up', async () => {
    show(<Page />)
    expect(region().getAttribute('role')).toBe('status')
    await click('say')
    expect(host()).toBe('body')
    await click('open')
    expect(host()).toBe('first')
    expect(toasts()).toHaveLength(1)
    await click('more')
    expect(host()).toBe('second')
    await click('shut')
    expect(host()).toBe('body')
    expect(document.querySelectorAll('.toast-region')).toHaveLength(1)
    expect(toasts()).toHaveLength(1)
    expect(within(region()).getByRole('button', { name: 'Undo' })).toBeTruthy()
  })
})
