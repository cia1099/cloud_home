import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ReceivedShare } from '../api/shares'
import { checkPicked } from './checkPicked'

const items = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, file_id: `f${i}` }) as ReceivedShare)
const shareOf = (href: string) => /received\/(s\d+)\//.exec(href)![1]

/** `HEAD` answers by share id; 200 when not named. */
function box(statuses: Record<string, number>) {
  const fetch = vi.fn(async (href: string, _init?: RequestInit) => new Response(null, { status: statuses[shareOf(href)] ?? 200 }))
  vi.stubGlobal('fetch', fetch)
  return fetch
}

afterEach(() => vi.unstubAllGlobals())

describe('checkPicked', () => {
  it('splits what may be saved from what is refused, with the reason, in the picked order', async () => {
    const fetch = box({ s1: 400, s2: 404, s4: 410 })
    const picked = items(6)
    const result = await checkPicked(picked)
    expect(result.passed).toEqual([picked[0], picked[3], picked[5]])
    expect(result.refused).toEqual([
      { item: picked[1], reason: 'empty' },
      { item: picked[2], reason: 'gone' },
      { item: picked[4], reason: 'gone' },
    ])
    expect(fetch.mock.calls.every(([, init]) => init?.method === 'HEAD')).toBe(true)
  })

  it('asks a few at a time, each item once', async () => {
    let running = 0
    let most = 0
    const fetch = vi.fn(async () => {
      most = Math.max(most, ++running)
      await new Promise((resolve) => setTimeout(resolve, 1))
      running--
      return new Response(null)
    })
    vi.stubGlobal('fetch', fetch)
    await checkPicked(items(20))
    expect(fetch).toHaveBeenCalledTimes(20)
    expect(most).toBe(4)
  })

  it('throws when the box cannot be asked', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))))
    await expect(checkPicked(items(3))).rejects.toMatchObject({ code: 'NETWORK' })
  })

  it('throws on an answer that is not about the item', async () => {
    box({ s1: 503 })
    await expect(checkPicked(items(3))).rejects.toMatchObject({ code: 'DRIVE_UNAVAILABLE' })
  })
})
