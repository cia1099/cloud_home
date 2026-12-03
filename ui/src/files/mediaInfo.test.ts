import { describe, expect, it } from 'vitest'
import { createQueue } from './mediaInfo'

const deferred = () => {
  let resolve!: () => void
  const promise = new Promise<void>((r) => (resolve = r))
  return { promise, resolve }
}

describe('createQueue', () => {
  it('never runs more than the limit at once and keeps the order', async () => {
    const enqueue = createQueue(2)
    const started: number[] = []
    const gates = [deferred(), deferred(), deferred()]
    const results = gates.map((gate, i) =>
      enqueue(async () => {
        started.push(i)
        await gate.promise
        return i
      }, new AbortController().signal),
    )
    expect(started).toEqual([0, 1])
    gates[0].resolve()
    await results[0]
    await Promise.resolve()
    expect(started).toEqual([0, 1, 2])
    gates[1].resolve()
    gates[2].resolve()
    expect(await Promise.all(results)).toEqual([0, 1, 2])
  })

  it('skips a task that was aborted while it waited', async () => {
    const enqueue = createQueue(1)
    const gate = deferred()
    const first = enqueue(() => gate.promise, new AbortController().signal)
    const controller = new AbortController()
    let ran = false
    const second = enqueue(async () => {
      ran = true
    }, controller.signal)
    controller.abort()
    gate.resolve()
    await first
    await expect(second).rejects.toMatchObject({ name: 'AbortError' })
    expect(ran).toBe(false)
  })
})
