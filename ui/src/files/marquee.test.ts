import { describe, expect, test } from 'vitest'
import { applyMarquee, boxOf, clampPoint, edgeSpeed, sameSet, tilesIn, type GridLayout } from './marquee'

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
