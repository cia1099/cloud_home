import { describe, expect, test } from 'vitest'
import { applyMarquee, boxOf, clampPoint, edgeSpeed, rowsIn, sameSet, slideSelection, tilesIn, TOUCH_EDGE, type GridLayout } from './marquee'

// 3 columns in 584 px: 24 px padding, 16 px gap, so tiles are 168 px wide at x = 24, 208, 392.
const layout: GridLayout = { columns: 3, width: 584, padding: 24, gap: 16, top: 20, rowHeight: 212, tileHeight: 196, height: 20 + 4 * 212 }

describe('tilesIn', () => {
  test('touching a tile with a corner selects it', () => {
    expect(tilesIn(boxOf({ x: 190, y: 200 }, { x: 210, y: 240 }), layout, 12)).toEqual([0, 1, 3, 4])
  })

  test('a rectangle in a gap selects nothing', () => {
    expect(tilesIn(boxOf({ x: 194, y: 100 }, { x: 200, y: 110 }), layout, 12)).toEqual([])
    expect(tilesIn(boxOf({ x: 30, y: 218 }, { x: 40, y: 230 }), layout, 12)).toEqual([])
  })

  test('rows far below the first screen are reachable and the count caps the index', () => {
    expect(tilesIn(boxOf({ x: 0, y: 0 }, { x: 600, y: layout.height }), layout, 10)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(tilesIn(boxOf({ x: 400, y: 640 }, { x: 410, y: 650 }), layout, 12)).toEqual([8])
  })
})

describe('applyMarquee', () => {
  const base = new Set(['a', 'b'])

  test('without a modifier the rectangle replaces the selection, an empty one clears it', () => {
    expect([...applyMarquee(base, ['c'], false)]).toEqual(['c'])
    expect(applyMarquee(base, [], false).size).toBe(0)
  })

  test('with a modifier it toggles against the selection held at press', () => {
    expect([...applyMarquee(base, ['b', 'c'], true)].sort()).toEqual(['a', 'c'])
    expect([...applyMarquee(base, [], true)].sort()).toEqual(['a', 'b'])
  })
})

test('clampPoint keeps the rectangle inside the grid', () => {
  expect(clampPoint({ x: -10, y: 5000 }, layout)).toEqual({ x: 0, y: layout.height })
})

test('sameSet compares members, not identity', () => {
  expect(sameSet(new Set(['a', 'b']), new Set(['b', 'a']))).toBe(true)
  expect(sameSet(new Set(['a']), new Set(['b']))).toBe(false)
  expect(sameSet(new Set(['a']), new Set(['a', 'b']))).toBe(false)
})

describe('edgeSpeed', () => {
  // A 600 px high area: the zones are 48 px.
  test('is 0 away from the edges and at the inner edge of the zone', () => {
    expect(edgeSpeed(300, 0, 600)).toBe(0)
    expect(edgeSpeed(48, 0, 600)).toBe(0)
    expect(edgeSpeed(552, 0, 600)).toBe(0)
  })

  test('ramps up to 20 px per frame at 48 px beyond the edge, in the right direction', () => {
    expect(edgeSpeed(0, 0, 600)).toBe(-10)
    expect(edgeSpeed(600, 0, 600)).toBe(10)
    expect(edgeSpeed(-48, 0, 600)).toBe(-20)
    expect(edgeSpeed(600 + 48, 0, 600)).toBe(20)
    expect(edgeSpeed(-500, 0, 600)).toBe(-20)
  })

  test('the zone is at most 20 % of a short area', () => {
    expect(edgeSpeed(50, 0, 100)).toBe(0)
    expect(edgeSpeed(10, 0, 100)).toBeLessThan(0)
  })
})

describe('rowsIn', () => {
  // The list: a 36 px header, then rows of 56 px.
  const at = (top: number, bottom: number, count = 10) => rowsIn(boxOf({ x: 0, y: top }, { x: 5, y: bottom }), 36, 56, count)

  test('a rectangle touches the rows it overlaps, whatever its width', () => {
    expect(at(100, 100)).toEqual([1])
    expect(at(90, 150)).toEqual([0, 1, 2])
  })

  test('the header selects nothing and the count caps the index', () => {
    expect(at(0, 20)).toEqual([])
    expect(at(0, 5000, 4)).toEqual([0, 1, 2, 3])
    expect(at(4000, 5000, 4)).toEqual([])
  })
})

describe('slideSelection', () => {
  const order = ['a', 'b', 'c', 'd', 'e']
  const base = new Set(['a', 'e'])

  test('adds the range between the held item and the one under the finger, either direction', () => {
    expect([...slideSelection(base, order, 2, 3, false)].sort()).toEqual(['a', 'c', 'd', 'e'])
    expect([...slideSelection(base, order, 2, 1, false)].sort()).toEqual(['a', 'b', 'c', 'e'])
  })

  test('sliding back shrinks it: the range is always recomputed from the selection at press', () => {
    expect([...slideSelection(base, order, 1, 1, false)].sort()).toEqual(['a', 'b', 'e'])
  })

  test('a slide that started on a selected item removes the range', () => {
    expect([...slideSelection(new Set(order), order, 1, 3, true)].sort()).toEqual(['a', 'e'])
  })
})

test('a finger gets a wider edge zone than the mouse', () => {
  expect(TOUCH_EDGE).toBeGreaterThan(48)
  expect(edgeSpeed(600 - 50, 0, 600)).toBe(0) // 50 px from the bottom: outside the mouse zone ...
  expect(edgeSpeed(600 - 50, 0, 600, TOUCH_EDGE)).toBeGreaterThan(0) // ... inside the finger's
  expect(edgeSpeed(600 + TOUCH_EDGE, 0, 600, TOUCH_EDGE)).toBe(20)
})
