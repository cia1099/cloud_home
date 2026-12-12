import { describe, expect, it } from 'vitest'
import { applyRowSelect, modeOf } from './rowSelection'

const order = ['a', 'b', 'c', 'd', 'e']

describe('applyRowSelect', () => {
  it('a plain click replaces the selection', () => {
    expect([...applyRowSelect(new Set(['a', 'b']), order, 'a', 'c', 'replace')]).toEqual(['c'])
  })
  it('a toggle adds and removes one row', () => {
    expect([...applyRowSelect(new Set(['a']), order, 'a', 'c', 'toggle')]).toEqual(['a', 'c'])
    expect([...applyRowSelect(new Set(['a', 'c']), order, 'c', 'c', 'toggle')]).toEqual(['a'])
  })
  it('a range adds everything between the anchor and the row, in either direction', () => {
    expect([...applyRowSelect(new Set(['b']), order, 'b', 'd', 'range')].sort()).toEqual(['b', 'c', 'd'])
    expect([...applyRowSelect(new Set(['d']), order, 'd', 'b', 'range')].sort()).toEqual(['b', 'c', 'd'])
  })
  it('a range without an anchor selects just the row', () => {
    expect([...applyRowSelect(new Set(), order, null, 'c', 'range')]).toEqual(['c'])
  })
})

describe('modeOf', () => {
  it('maps the modifiers', () => {
    expect(modeOf({ shiftKey: false, metaKey: false, ctrlKey: false })).toBe('replace')
    expect(modeOf({ shiftKey: false, metaKey: true, ctrlKey: false })).toBe('toggle')
    expect(modeOf({ shiftKey: false, metaKey: false, ctrlKey: true })).toBe('toggle')
    expect(modeOf({ shiftKey: true, metaKey: true, ctrlKey: false })).toBe('range')
  })
})
