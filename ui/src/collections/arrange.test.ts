import { describe, expect, it } from 'vitest'
import { moveItem, stepIndex } from './arrange'

describe('moveItem', () => {
  it('moves an item forward and backward without changing the input', () => {
    const list = ['a', 'b', 'c', 'd']
    expect(moveItem(list, 0, 2)).toEqual(['b', 'c', 'a', 'd'])
    expect(moveItem(list, 3, 1)).toEqual(['a', 'd', 'b', 'c'])
    expect(list).toEqual(['a', 'b', 'c', 'd'])
  })

  it('ignores a move to the same place or from outside the list', () => {
    expect(moveItem(['a', 'b'], 1, 1)).toEqual(['a', 'b'])
    expect(moveItem(['a', 'b'], 5, 0)).toEqual(['a', 'b'])
  })
})

describe('stepIndex', () => {
  it('moves by one across and by a row up and down, staying in the list', () => {
    expect(stepIndex(4, 'ArrowRight', 3, 10, false)).toBe(5)
    expect(stepIndex(4, 'ArrowDown', 3, 10, false)).toBe(7)
    expect(stepIndex(4, 'ArrowUp', 3, 10, false)).toBe(1)
    expect(stepIndex(0, 'ArrowLeft', 3, 10, false)).toBe(0)
    expect(stepIndex(8, 'ArrowDown', 3, 10, false)).toBe(9)
  })

  it('reverses left and right in a right-to-left page', () => {
    expect(stepIndex(4, 'ArrowRight', 3, 10, true)).toBe(3)
  })
})
