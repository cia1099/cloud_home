import { afterEach, describe, expect, it, vi } from 'vitest'
import { setFolderColor } from './files'

afterEach(() => vi.unstubAllGlobals())

const stub = (status: number, body: unknown) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })))

describe('setFolderColor', () => {
  it('PUTs the colour to the folder and returns the updated folder', async () => {
    stub(200, { data: { id: 'a/1', color: 'red' } })
    await expect(setFolderColor('a/1', 'red')).resolves.toMatchObject({ color: 'red' })
    const [url, init] = vi.mocked(fetch).mock.calls[0]
    expect(String(url)).toBe('/api/v1/folders/a%2F1/color')
    expect(init?.method).toBe('PUT')
    expect(JSON.parse(String(init?.body))).toEqual({ color: 'red' })
  })

  it('sends null to clear the colour', async () => {
    stub(200, { data: { id: 'a', color: null } })
    await setFolderColor('a', null)
    expect(JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body))).toEqual({ color: null })
  })

  it('surfaces the API error code', async () => {
    stub(400, { error: { code: 'INVALID_FOLDER_COLOR', message: 'no' } })
    await expect(setFolderColor('a', 'teal')).rejects.toMatchObject({ code: 'INVALID_FOLDER_COLOR' })
  })
})
