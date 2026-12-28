import { describe, expect, test } from 'vitest'
import { buildSections, sectionDays } from './sections'
import { bucketSlots, listSlots, MAX_SLOTS, slotWindow } from './stripSlots'
import { testPhoto } from './testPhoto'
import { dayOf, type Photo } from '../api/photos'

const photo = (id: string, day: string) => testPhoto({ id, taken_at: `${day}T10:00:00Z` })
const ids = (slots: { total: number; at: (i: number) => Photo | null }) => Array.from({ length: slots.total }, (_, i) => slots.at(i)?.id ?? null)

const DAYS = [
  { date: '2026-03-03', count: 2 },
  { date: '2026-03-02', count: 1 },
  { date: '2026-03-01', count: 3 },
]
const [a, b, c, d, e, f] = [photo('a', '2026-03-03'), photo('b', '2026-03-03'), photo('c', '2026-03-02'), photo('d', '2026-03-01'), photo('e', '2026-03-01'), photo('f', '2026-03-01')]
const all = new Map([
  ['2026-03-03', [a, b]],
  ['2026-03-02', [c]],
  ['2026-03-01', [d, e, f]],
])

describe('bucketSlots', () => {
  test('has the full length from the counts before anything is loaded', () => {
    const slots = bucketSlots(DAYS, new Map([['2026-03-02', [c]]]), dayOf)
    expect(ids(slots)).toEqual([null, null, 'c', null, null, null])
    expect(slots.indexOf(c)).toBe(2)
    expect(slots.indexOf(a)).toBe(-1)
  })

  test('keeps the order of the timeline: newest day first', () => {
    const slots = bucketSlots(DAYS, all, dayOf)
    expect(ids(slots)).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
    expect(slots.indexOf(e)).toBe(4)
  })

  test('keeps the order of an album: the one bucket as it is', () => {
    const slots = bucketSlots([{ date: 'album', count: 3 }], new Map([['album', [e, a, c]]]), () => 'album')
    expect(ids(slots)).toEqual(['e', 'a', 'c'])
    expect(slots.indexOf(c)).toBe(2)
  })

  test('keeps the order of By Place: section by section, the country bands empty, No Location last', () => {
    const sections = buildSections({ countries: [{ country: 'FR', count: 2, cities: [{ place: 'paris', name: 'Paris', count: 2 }] }], no_location: { count: 1 } })
    const slots = bucketSlots(sectionDays(sections), new Map([['p:paris', [d, a]], ['none', [f]]]), (p) => (p.id === 'f' ? 'none' : 'p:paris'))
    expect(ids(slots)).toEqual(['d', 'a', 'f'])
  })

  test('a photo that left closes its slot, and Undo puts it back', () => {
    const without = bucketSlots(DAYS, new Map(all).set('2026-03-01', [d, f]), dayOf)
    expect(ids(without)).toEqual(['a', 'b', 'c', 'd', 'f'])
    expect(ids(bucketSlots(DAYS, all, dayOf))).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
  })

  test('finds a marked slot again after photos left before it, and the next photo when it left itself', () => {
    const slots = bucketSlots(DAYS, all, dayOf)
    const marked = slots.mark(4)
    const fewer = bucketSlots(DAYS, new Map(all).set('2026-03-03', [a]), dayOf)
    expect(fewer.find(marked)).toBe(3)
    expect(bucketSlots(DAYS, new Map(all).set('2026-03-01', [d, f]), dayOf).find(marked)).toBe(4)
    expect(bucketSlots(DAYS.slice(0, 2), all, dayOf).find(marked)).toBe(-1)
  })

  test('asks for the buckets of the slots in view', () => {
    const slots = bucketSlots(DAYS, new Map(), dayOf)
    expect(slots.buckets(0, 2)).toEqual(['2026-03-03'])
    expect(slots.buckets(1, 4)).toEqual(['2026-03-03', '2026-03-02', '2026-03-01'])
  })

  test('asks for an emptied day beside the range too, so a photo restored there comes back', () => {
    const emptied = bucketSlots(DAYS, new Map(all).set('2026-03-03', []), dayOf)
    expect(emptied.buckets(0, 1)).toEqual(['2026-03-03', '2026-03-02'])
  })
})

describe('listSlots', () => {
  const list = [e, a, c].map((p) => ({ id: p.id, day: dayOf(p) }))

  test('keeps the order of the list, with the photos that are loaded', () => {
    const slots = listSlots(list, new Map([['a', a]]))
    expect(ids(slots)).toEqual([null, 'a', null])
    expect(slots.indexOf(c)).toBe(2)
    expect(slots.buckets(0, 2)).toEqual(['2026-03-01', '2026-03-03'])
  })

  test('finds a marked slot after one left before it', () => {
    const marked = listSlots(list, new Map()).mark(2)
    expect(listSlots(list.slice(1), new Map()).find(marked)).toBe(1)
  })
})

describe('slotWindow', () => {
  test('holds the slots in view and one width on each side', () => {
    expect(slotWindow(6400, 640, 64, 20_000)).toEqual([90, 120])
    expect(slotWindow(0, 640, 64, 20_000)).toEqual([0, 20])
  })

  test('never holds more than the page may, also on a very wide strip', () => {
    const [from, to] = slotWindow(64_000, 2560, 64, 20_000)
    expect(to - from).toBe(MAX_SLOTS - 1)
    expect(from).toBeLessThanOrEqual(1000)
    expect(to).toBeGreaterThan(1040)
  })

  test('stops at the ends', () => {
    expect(slotWindow(1_279_000, 1280, 64, 20_000)[1]).toBe(20_000)
    expect(slotWindow(0, 1280, 64, 3)).toEqual([0, 3])
  })
})
