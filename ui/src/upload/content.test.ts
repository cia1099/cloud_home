import { afterEach, expect, it, vi } from 'vitest'
import type { FileItem } from '../api/files'
import { sameContent } from './content'

afterEach(() => vi.unstubAllGlobals())

const item = { id: 'f1' } as FileItem
const boxHolds = (...pieces: string[]) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(new ReadableStream({ start: (out) => (pieces.forEach((piece) => out.enqueue(new TextEncoder().encode(piece))), out.close()) }))),
  )

it.each([
  [['new ', 'a!'], true],
  [['other!'], false],
  [['new a'], false],
  [['new a!', '!'], false],
])('compares piece by piece: %j', async (pieces, same) => {
  boxHolds(...pieces)
  await expect(sameContent(new Blob(['new a!']), item)).resolves.toBe(same)
  expect(vi.mocked(fetch).mock.calls[0][0]).toBe('/api/v1/files/f1/download')
})
