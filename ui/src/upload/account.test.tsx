// @vitest-environment happy-dom
import { cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { api, setApiAccount } from '../api/client'
import { UploadProvider } from './UploadProvider'
import { useUploadStore } from './useUpload'
import type { UploadStore } from './store'

const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })

/** Every upload the page starts; the test answers them. */
const sent: FakeXhr[] = []
class FakeXhr {
  headers: Record<string, string> = {}
  status = 0
  statusText = ''
  response: unknown = null
  responseType = ''
  upload: { onprogress?: unknown } = {}
  onload?: () => void
  onerror?: () => void
  onabort?: () => void
  aborted = false
  open() {}
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value
  }
  send() {
    sent.push(this)
  }
  abort() {
    this.aborted = true
    this.onabort?.()
  }
  reply(status: number, body: unknown) {
    this.status = status
    this.response = body
    this.onload?.()
  }
}

afterEach(() => {
  cleanup()
  sent.length = 0
  setApiAccount('nobody')
  setApiAccount(null)
  vi.unstubAllGlobals()
})

it('stops the whole queue on ACCOUNT_CHANGED and sends nothing more', async () => {
  const fetch = vi.fn(async (_url: string, _init?: RequestInit) => answer(200, { data: { max_upload_bytes: 1e9 } }))
  vi.stubGlobal('fetch', fetch)
  vi.stubGlobal('XMLHttpRequest', FakeXhr)
  setApiAccount('account-a')
  let store: UploadStore | undefined
  function Grab() {
    store = useUploadStore()
    return null
  }
  render(
    <UploadProvider>
      <Grab />
    </UploadProvider>,
  )
  const files = Array.from({ length: 8 }, (_, i) => ({ file: new File(['x'], `private${i}.txt`), dirs: [] }))
  store!.add({ files, folders: [] }, { id: null, name: 'My Drive' })
  await waitFor(() => expect(sent.length).toBeGreaterThan(0))
  const running = [...sent]
  expect(running.length).toBeLessThan(files.length)
  expect(running.every((xhr) => xhr.headers['X-Account-Id'] === 'account-a')).toBe(true)
  const requests = fetch.mock.calls.length

  running[0].reply(409, { error: { code: 'ACCOUNT_CHANGED', message: 'x' } })
  await expect(api('/files')).rejects.toMatchObject({ code: 'ACCOUNT_CHANGED' })
  await new Promise((resolve) => setTimeout(resolve, 20))

  expect(sent).toHaveLength(running.length)
  expect(running.slice(1).every((xhr) => xhr.aborted)).toBe(true)
  expect(fetch).toHaveBeenCalledTimes(requests)
})
