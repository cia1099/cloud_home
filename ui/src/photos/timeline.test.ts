import { describe, expect, it } from 'vitest'
import type { Photo, TimelineDay } from '../api/photos'
import { testPhoto } from './testPhoto'
import { chunkDays, groupDays, groupInputs, groupKey, groupLabel, loadedPhotos, localDateKey, monthYear, neighborOf, visibleRangeText } from './timeline'

describe('visibleRangeText', () => {
  it('is empty in a manual album, whose single group is keyed "album" and not a date', () => {
    expect(() => visibleRangeText('album', true, 'en')).not.toThrow()
    expect(visibleRangeText('album', true, 'en')).toBe('')
  })

  it('names the month of a dated group', () => {
    expect(visibleRangeText('2026-03-14', false, 'en')).toBe('March 2026')
    expect(visibleRangeText(null, false, 'en')).toBe('')
  })
})

const days: TimelineDay[] = [
  { date: '2026-11-28', count: 5 },
  { date: '2026-11-24', count: 3 },
  { date: '2026-10-31', count: 2 },
  { date: '2025-12-30', count: 4 },
  { date: '2025-12-02', count: 1 },
]

const photo = (id: string, date: string, width: number | null = 400, height: number | null = 300): Photo => testPhoto({ id, name: `${id}.jpg`, width, height, taken_at: `${date}T10:00:00Z` })

describe('groupDays', () => {
  it('groups by day, month and year, newest first, with counts', () => {
    expect(groupDays(days, 'days').map((g) => [g.key, g.count])).toEqual(days.map((d) => [d.date, d.count]))
    expect(groupDays(days, 'months').map((g) => [g.key, g.count])).toEqual([['2026-11', 8], ['2026-10', 2], ['2025-12', 5]])
    const years = groupDays(days, 'years')
    expect(years.map((g) => [g.key, g.count, g.date])).toEqual([['2026', 10, '2026-11-28'], ['2025', 5, '2025-12-30']])
    expect(years[0].dates).toEqual(['2026-11-28', '2026-11-24', '2026-10-31'])
  })

  it('skips days without photos', () => {
    expect(groupDays([{ date: '2026-01-02', count: 0 }], 'days')).toEqual([])
    expect(groupKey('2026-11-28', 'months')).toBe('2026-11')
  })
})

describe('chunkDays', () => {
  it('packs consecutive days up to the limit and never splits a day', () => {
    const chunks = chunkDays(days, 8)
    expect(chunks.map((c) => c.dates)).toEqual([['2026-11-28', '2026-11-24'], ['2026-10-31', '2025-12-30', '2025-12-02']])
    expect(chunks[0]).toMatchObject({ from: '2026-11-24', to: '2026-11-28', id: '2026-11-28..2026-11-24' })
    expect(chunkDays([{ date: '2026-01-01', count: 900 }], 400)).toHaveLength(1)
    expect(chunkDays([], 400)).toEqual([])
  })
})

describe('groupInputs', () => {
  it('is loaded only when every day of the group is', () => {
    const byDay = new Map([['2026-11-28', [photo('a', '2026-11-28'), photo('b', '2026-11-28', null, null)]]])
    const months = groupInputs(groupDays(days, 'months'), byDay)
    expect(months[0].photos).toBeNull()
    expect(months[0].count).toBe(8)
    const daily = groupInputs(groupDays(days, 'days'), byDay)
    expect(daily[0].photos).toEqual([{ id: 'a', aspect: 400 / 300 }, { id: 'b', aspect: 1 }])
    expect(daily[1].photos).toBeNull()
  })

  it('lists loaded photos across days in order', () => {
    const byDay = new Map([['2026-11-24', [photo('c', '2026-11-24')]], ['2026-11-28', [photo('a', '2026-11-28'), photo('b', '2026-11-28')]]])
    expect(loadedPhotos(days, byDay).map((p) => p.id)).toEqual(['a', 'b', 'c'])
  })
})

describe('neighborOf', () => {
  const a = photo('a', '2026-11-28')
  const b = photo('b', '2026-11-28')
  const c = photo('c', '2026-11-24')

  it('steps inside a day and across days', () => {
    const byDay = new Map([['2026-11-28', [a, b]], ['2026-11-24', [c]]])
    expect(neighborOf(days, byDay, a, 1, '2026-11-28')).toEqual({ photo: b })
    expect(neighborOf(days, byDay, b, 1, '2026-11-28')).toEqual({ photo: c })
    expect(neighborOf(days, byDay, c, -1, '2026-11-24')).toEqual({ photo: b })
    expect(neighborOf(days, byDay, a, -1, '2026-11-28')).toBeNull()
  })

  it('asks for the next day when it is not loaded, and stops at the oldest photo', () => {
    const byDay = new Map([['2026-11-28', [a, b]]])
    expect(neighborOf(days, byDay, b, 1, '2026-11-28')).toEqual({ pending: '2026-11-24' })
    const all = new Map(days.map((d) => [d.date, [photo(`x${d.date}`, d.date)]]))
    expect(neighborOf(days, all, photo('x2025-12-02', '2025-12-02'), 1, '2025-12-02')).toBeNull()
  })

  it('walks By Place buckets in display order, skipping a country band that holds no photos, whatever day a photo was taken', () => {
    const sections = [{ date: 'c:FR', count: 0 }, { date: 'p:Paris, FR', count: 2 }, { date: 'p:Lyon, FR', count: 1 }, { date: 'none', count: 1 }]
    const paris = [photo('p1', '2020-01-01'), photo('p2', '2024-01-01')]
    const byBucket = new Map([['p:Paris, FR', paris], ['p:Lyon, FR', [photo('l1', '2021-01-01')]]])
    expect(neighborOf(sections, byBucket, paris[1], 1, 'p:Paris, FR')).toEqual({ photo: photo('l1', '2021-01-01') })
    expect(neighborOf(sections, byBucket, byBucket.get('p:Lyon, FR')![0], 1, 'p:Lyon, FR')).toEqual({ pending: 'none' })
    expect(neighborOf(sections, byBucket, paris[0], -1, 'p:Paris, FR')).toBeNull()
  })
})

describe('labels', () => {
  const today = '2026-11-28'

  it('names today and yesterday, then weekday and date, adding the year for other years', () => {
    expect(groupLabel('2026-11-28', 'days', 'en', today)).toBe('Today')
    expect(groupLabel('2026-11-27', 'days', 'en', today)).toBe('Yesterday')
    expect(groupLabel('2026-11-24', 'days', 'en', today)).toBe('Tue, Nov 24')
    expect(groupLabel('2025-11-24', 'days', 'en', today)).toBe('Mon, Nov 24, 2025')
    expect(groupLabel('2026-11-28', 'days', 'zh-Hans-CN', today)).toBe('今天')
    expect(groupLabel('2026-11-27', 'days', 'zh-Hant-TW', today)).toBe('昨天')
  })

  it('formats months and years per locale', () => {
    expect(groupLabel('2026-11', 'months', 'en', today)).toBe('November 2026')
    expect(groupLabel('2026-11', 'months', 'zh-Hans-CN', today)).toBe('2026年11月')
    expect(groupLabel('2026-11', 'months', 'zh-Hant-TW', today)).toBe('2026年11月')
    expect(groupLabel('2026', 'years', 'en', today)).toBe('2026')
    expect(groupLabel('2026', 'years', 'zh-Hans-CN', today)).toBe('2026年')
    expect(monthYear('2025-03-09', 'en')).toBe('March 2025')
  })

  it('reads a local date key', () => {
    expect(localDateKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
  })
})
