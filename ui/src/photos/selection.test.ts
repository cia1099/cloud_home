import { describe, expect, it } from 'vitest'
import { extendTo, toggleGroup } from './selection'

const order = ['a', 'b', 'c', 'd', 'e', 'f']

describe('extendTo', () => {
  it('adds the photos between the anchor and the target, keeping earlier picks, in either direction', () => {
    expect([...extendTo(new Set(['f']), order, 'b', 'd')].sort()).toEqual(['b', 'c', 'd', 'f'])
    expect([...extendTo(new Set(), order, 'e', 'c')].sort()).toEqual(['c', 'd', 'e'])
  })

  it('selects just the target without an anchor', () => {
    expect([...extendTo(new Set(), order, null, 'c')]).toEqual(['c'])
  })
})

describe('toggleGroup', () => {
  it('selects the whole group, or clears it when it is fully selected', () => {
    expect([...toggleGroup(new Set(['a']), ['a', 'b', 'c'])].sort()).toEqual(['a', 'b', 'c'])
    expect([...toggleGroup(new Set(['a', 'b', 'c', 'x']), ['a', 'b', 'c'])]).toEqual(['x'])
  })

  it('leaves the selection alone for a group that is not loaded', () => {
    expect([...toggleGroup(new Set(['x']), [])]).toEqual(['x'])
  })
})
