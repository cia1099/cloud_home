// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nContext } from '../i18n/useI18n'
import { i18n, stubDialog } from '../update/testSupport'
import { ToastContext } from '../toast/useToast'
import type { SeparateFile } from '../api/download'
import { useSaveFiles } from './useSaveFiles'

const photos: SeparateFile[] = [
  { name: 'a.jpg', href: '/f/a', mime: 'image/jpeg' },
  { name: 'b.mov', href: '/f/b', mime: 'video/quicktime' },
]

function Harness({ files }: { files: SeparateFile[] }) {
  const saver = useSaveFiles()
  return (
    <>
      <button type="button" onClick={() => void saver.start(files)}>
        go
      </button>
      {saver.panel}
    </>
  )
}

const show = (files = photos) =>
  render(
    <I18nContext value={i18n('en')}>
      <ToastContext value={() => undefined}>
        <Harness files={files} />
      </ToastContext>
    </I18nContext>,
  )

let share: ReturnType<typeof vi.fn>
beforeEach(() => {
  stubDialog()
  share = vi.fn(async () => undefined)
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }))
  vi.stubGlobal('navigator', { share, canShare: () => true })
  vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([1]))))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('useSaveFiles on a phone', () => {
  it('opens the share sheet with the fetched files and shows nothing afterwards', async () => {
    show()
    fireEvent.click(screen.getByText('go'))
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1))
    const { files } = share.mock.calls[0][0] as { files: File[] }
    expect(files.map((f) => f.name)).toEqual(['a.jpg', 'b.mov'])
    await waitFor(() => expect(screen.queryByRole('dialog', { hidden: true })).toBeNull())
  })

  it('shows a Share button when the tap expired, and shares from the second tap', async () => {
    share.mockRejectedValueOnce(new DOMException('x', 'NotAllowedError'))
    show()
    fireEvent.click(screen.getByText('go'))
    const button = await screen.findByRole('button', { name: 'Share', hidden: true })
    expect(screen.getByText('2 items are ready to save')).toBeTruthy()
    await act(async () => fireEvent.click(button))
    expect(share).toHaveBeenCalledTimes(2)
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Share', hidden: true })).toBeNull())
  })

  it('closing the share sheet is not an error and starts no download', async () => {
    share.mockRejectedValueOnce(new DOMException('x', 'AbortError'))
    show()
    fireEvent.click(screen.getByText('go'))
    await waitFor(() => expect(share).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByRole('dialog', { hidden: true })).toBeNull())
  })

  it('lists the files to start by hand when the images cannot be shared', async () => {
    vi.stubGlobal('navigator', { share, canShare: () => false })
    show()
    fireEvent.click(screen.getByText('go'))
    expect(await screen.findByText('Downloading 2 files')).toBeTruthy()
    expect(share).not.toHaveBeenCalled()
  })
})
