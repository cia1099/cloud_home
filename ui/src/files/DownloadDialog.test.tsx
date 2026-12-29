// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/client'
import type { ArchiveWatch } from '../api/download'
import { I18nProvider } from '../i18n/I18nProvider'
import { en } from '../i18n/messages/en'
import { DownloadDialog } from './Dialogs'

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn()
  HTMLDialogElement.prototype.close = vi.fn()
})
afterEach(cleanup)

/** The dialog with a download that the test settles by hand. */
function open() {
  const calls: { watch: ArchiveWatch; resolve: () => void; reject: (cause: unknown) => void }[] = []
  const onClose = vi.fn()
  const view = render(
    <I18nProvider>
      <DownloadDialog count={2} onDownload={(_format, watch) => new Promise<void>((resolve, reject) => calls.push({ watch, resolve, reject }))} onClose={onClose} />
    </I18nProvider>,
  )
  const go = screen.getByRole('button', { name: en['download.action'], hidden: true }) as HTMLButtonElement
  fireEvent.click(go)
  return { calls, onClose, go, unmount: view.unmount }
}

describe('DownloadDialog', () => {
  it('shows that it works and how much has arrived, and announces only the first', () => {
    const { calls, go } = open()
    const status = screen.getByRole('status', { hidden: true })
    expect([status.textContent, go.disabled]).toEqual([en['sf.preparing'], true])
    act(() => calls[0].watch.onProgress?.(12_300_000))
    expect(screen.getByText('12.3 MB received')).not.toBe(status)
    expect(status.textContent).toBe(en['sf.preparing'])
    // one visible line: the state is left to the screen reader
    expect(status.className).toBe('sr-only')
  })

  it('keeps the format while it works, with the focus on Cancel', () => {
    const { go } = open()
    expect(go.closest('form')?.querySelector('fieldset')?.disabled).toBe(true)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: en['files.cancel'], hidden: true }))
  })

  it('stops the download when it is taken off the page', () => {
    const { calls, unmount } = open()
    unmount()
    expect(calls[0].watch.signal?.aborted).toBe(true)
  })

  it('leaves a download that was accepted running after it closes', async () => {
    const { calls, unmount } = open()
    await act(async () => calls[0].resolve())
    unmount()
    expect(calls[0].watch.signal?.aborted).toBe(false)
  })

  it.each([
    ['Cancel', () => fireEvent.click(screen.getByRole('button', { name: en['files.cancel'], hidden: true }))],
    ['Esc', () => fireEvent(screen.getByRole('dialog', { hidden: true }), new Event('cancel', { cancelable: true }))],
    ['a click outside', () => fireEvent.mouseDown(screen.getByRole('dialog', { hidden: true }))],
  ])('%s stops the download', async (_how, run) => {
    const { calls, onClose } = open()
    run()
    expect(calls[0].watch.signal?.aborted).toBe(true)
    await act(async () => calls[0].reject(new DOMException('', 'AbortError')))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('alert', { hidden: true })).toBeNull()
  })

  it('says that the download did not finish and allows another try', async () => {
    const { calls, onClose, go } = open()
    await act(async () => calls[0].reject(new ApiError(0, 'DOWNLOAD_INCOMPLETE', '')))
    expect(screen.getByRole('alert', { hidden: true }).textContent).toBe(en['error.DOWNLOAD_INCOMPLETE'])
    expect(go.disabled).toBe(false)
    expect(document.activeElement).toBe(go)
    fireEvent.click(go)
    expect(screen.queryByRole('alert', { hidden: true })).toBeNull()
    await act(async () => calls[1].resolve())
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
