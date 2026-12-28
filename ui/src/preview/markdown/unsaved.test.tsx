// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getFile, saveContent, type FileItem } from '../../api/files'
import { I18nProvider } from '../../i18n/I18nProvider'
import { en } from '../../i18n/messages/en'
import MarkdownDocument from './MarkdownDocument'

vi.mock('./MarkdownBody', () => ({ MarkdownBody: () => null }))
vi.mock('../../api/files', () => ({ getFile: vi.fn(), saveContent: vi.fn() }))

const FILE = { id: 'f', name: 'trip.md', updated_at: 'v1' } as FileItem
const onClose = vi.fn()
const onKeep = vi.fn()

beforeEach(() => {
  localStorage.setItem('lang', 'en')
  vi.mocked(getFile).mockResolvedValue(FILE)
  vi.mocked(saveContent).mockReset().mockResolvedValue({ ...FILE, updated_at: 'v2' })
  onClose.mockReset()
  onKeep.mockReset()
  vi.stubGlobal('fetch', vi.fn(async () => new Response('old text')))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

/** Opens the editor and types; `close` then asks the document to leave, as the preview does. */
async function edited() {
  const view = (closing: boolean) => (
    <I18nProvider>
      <MarkdownDocument id="f" name="trip.md" sizeBytes={8} src="/raw" download="/dl" onSaved={() => undefined} closing={closing} onClose={onClose} onKeep={onKeep} />
    </I18nProvider>
  )
  const page = render(view(false))
  fireEvent.click(await screen.findByRole('button', { name: en['md.edit'] }))
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'new text' } })
  return { close: () => page.rerender(view(true)) }
}
const alert = () => screen.getByRole('alertdialog')
const press = (name: string) => act(async () => void fireEvent.click(within(alert()).getByRole('button', { name })))

describe('unsaved Markdown', () => {
  it('offers Save (focused), Discard and Keep Editing', async () => {
    const page = await edited()
    page.close()
    const buttons = within(alert()).getAllByRole('button')
    expect(buttons.map((b) => b.textContent)).toEqual([en['md.save'], en['md.discard'], en['md.keep_editing']])
    expect(document.activeElement).toBe(buttons[0])
  })

  it('saves and then closes', async () => {
    const page = await edited()
    page.close()
    await press(en['md.save'])
    expect(saveContent).toHaveBeenCalledWith('f', 'new text', 'v1')
    expect(onClose).toHaveBeenCalled()
  })

  it('stays open with the text when the save fails', async () => {
    vi.mocked(saveContent).mockRejectedValue(new Error('no'))
    const page = await edited()
    page.close()
    await press(en['md.save'])
    expect(onClose).not.toHaveBeenCalled()
    expect(onKeep).toHaveBeenCalled()
    expect(screen.getByRole<HTMLTextAreaElement>('textbox').value).toBe('new text')
  })

  it('keeps editing on Esc and on Keep Editing', async () => {
    const page = await edited()
    page.close()
    fireEvent(alert(), new Event('cancel', { cancelable: true }))
    await press(en['md.keep_editing'])
    expect(onKeep).toHaveBeenCalledTimes(2)
    expect(onClose).not.toHaveBeenCalled()
    expect(saveContent).not.toHaveBeenCalled()
  })

  it('closes without saving on Discard', async () => {
    const page = await edited()
    page.close()
    await press(en['md.discard'])
    expect(onClose).toHaveBeenCalled()
    expect(saveContent).not.toHaveBeenCalled()
  })

  it('asks the same before leaving the editor with Done', async () => {
    await edited()
    fireEvent.click(screen.getByRole('button', { name: en['md.done'] }))
    await press(en['md.save'])
    expect(saveContent).toHaveBeenCalled()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
  })
})
