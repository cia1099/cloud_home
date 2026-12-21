import { beforeEach, describe, expect, it, vi } from 'vitest'
import { amapProvider } from './amap'
import { googleProvider } from './google'

vi.mock('./loadScript', () => ({ loadScript: () => Promise.resolve() }))

describe('a provider that refuses the key', () => {
  beforeEach(() => {
    vi.stubGlobal('window', globalThis)
    vi.stubGlobal('location', { origin: 'http://box.test' })
  })

  it('Google: window.gm_authFailure tells the listener, also one added afterwards', async () => {
    const provider = googleProvider({ id: 'google', api_key: 'k', map_id: null, service_path: null }, 'en')
    const heard = vi.fn()
    provider.onKeyRejected(heard)
    void provider.load() // never completes here: Google's callback does not fire for a refused key in this scripted run
    await Promise.resolve()
    const hook = (window as unknown as { gm_authFailure: () => void }).gm_authFailure
    hook()
    expect(heard).toHaveBeenCalledTimes(1)
    const late = vi.fn()
    provider.onKeyRejected(late)
    expect(late).toHaveBeenCalledTimes(1)
  })

  it('AMap: an INVALID_USER_KEY answer to the check lookup tells the listener; a good answer does not', async () => {
    const answer = { status: 'error', info: 'INVALID_USER_KEY' }
    class Geocoder {
      getAddress(_at: [number, number], done: (status: string, result: unknown) => void) {
        done(answer.status, answer.info)
      }
    }
    ;(window as unknown as { AMap: unknown }).AMap = { Geocoder, plugin: (_names: string[], ready: () => void) => ready() }
    const config = { id: 'amap' as const, api_key: 'k', map_id: null, service_path: '/s' }

    const refused = amapProvider(config)
    const heard = vi.fn()
    refused.onKeyRejected(heard)
    await refused.load()
    expect(heard).toHaveBeenCalledTimes(1)

    answer.status = 'complete'
    answer.info = 'OK'
    const fine = amapProvider(config)
    const quiet = vi.fn()
    fine.onKeyRejected(quiet)
    await fine.load()
    expect(quiet).not.toHaveBeenCalled()
  })
})
