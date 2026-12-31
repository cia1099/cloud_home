// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Providers } from '../update/testHarness'
import { makeHarness, stubDialog } from '../update/testSupport'
import { AddToAlbumDialog } from './AddToAlbumDialog'

// The live updates of the box are not part of this.
vi.mock('../sse/useEventStream', () => ({ useStreamEvent: () => undefined, useStreamStatus: () => 'open' }))

const album = { id: 'a1', name: 'Kyoto', kind: 'album', item_count: 0, cover_file_id: null }
const onAdded = vi.fn()
const onClose = vi.fn()

beforeEach(() => {
  stubDialog()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => new Response(JSON.stringify({ data: init?.method === 'POST' ? { changed: 1 } : [album] }), { status: 200 })),
  )
  render(
    <MemoryRouter>
      <Providers harness={makeHarness()}>
        <AddToAlbumDialog ids={['p1']} onAdded={onAdded} onClose={onClose} />
      </Providers>
    </MemoryRouter>,
  )
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('Add to Album keeps the selection unless the photos went in (R-127)', () => {
  it.each([
    ['Cancel', () => fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))],
    ['Esc', () => fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))],
    ['a click outside', () => fireEvent.mouseDown(screen.getByRole('dialog'))],
  ])('%s closes without "added"', async (_name, close) => {
    await screen.findByText('Kyoto')
    close()
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onAdded).not.toHaveBeenCalled()
  })

  it('choosing an album reports "added" and closes', async () => {
    fireEvent.click(await screen.findByText('Kyoto'))
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(onAdded).toHaveBeenCalledTimes(1)
  })
})
