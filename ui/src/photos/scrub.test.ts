import { describe, expect, it } from 'vitest'
import { fractionAt, markPosition, placeMarks, scrubMarks } from './scrub'

describe('markPosition', () => {
  it('maps the stream onto the rail with a 4 px inset at both ends', () => {
    expect(markPosition(0, 10000, 1000, 500)).toBe(4)
    expect(markPosition(9000, 10000, 1000, 500)).toBe(496)
    expect(markPosition(4500, 10000, 1000, 500)).toBe(250)
    expect(markPosition(9999, 10000, 1000, 500)).toBe(496)
  })

  it('round-trips with fractionAt', () => {
    expect(fractionAt(markPosition(2700, 10000, 1000, 500), 500)).toBeCloseTo(0.3)
    expect(fractionAt(-20, 500)).toBe(0)
    expect(fractionAt(900, 500)).toBe(1)
  })
})

describe('scrubMarks', () => {
  const groups = [
    { date: '2026-11-28', y: 0 },
    { date: '2026-11-20', y: 300 },
    { date: '2026-10-02', y: 900 },
    { date: '2026-09-30', y: 960 },
    { date: '2025-12-31', y: 4000 },
    { date: '2025-12-30', y: 4100 },
    { date: '2025-08-01', y: 6000 },
  ]

  it('labels each year once and dots each month, dropping marks that crowd the previous one', () => {
    const marks = scrubMarks(groups, 8000, 800, 800, 'days')
    expect(marks.labels.map((l) => l.text)).toEqual(['2026', '2025'])
    expect(marks.labels[0].pos).toBe(4)
    // october is 900/7200 of the way, september only 60 px of content later: closer than 9 px on a 800 px rail
    expect(marks.dots.length).toBeGreaterThanOrEqual(2)
    for (let i = 1; i < marks.dots.length; i++) expect(marks.dots[i] - marks.dots[i - 1]).toBeGreaterThanOrEqual(9)
  })

  it('has no month dots at the Years zoom', () => {
    expect(scrubMarks(groups, 8000, 800, 800, 'years').dots).toEqual([])
  })

  it('skips a year label that would sit within 22 px of the previous one', () => {
    const tight = [{ date: '2026-01-02', y: 0 }, { date: '2025-12-31', y: 50 }, { date: '2024-01-01', y: 5000 }]
    expect(scrubMarks(tight, 6000, 800, 500, 'days').labels.map((l) => l.text)).toEqual(['2026', '2024'])
  })
})

describe('placeMarks', () => {
  it('puts one stop at each country band and leaves the last one without a label', () => {
    const marks = placeMarks([{ code: 'FR', y: 0 }, { code: 'JP', y: 3000 }, { code: 'US', y: 6000 }], 8000, 800, 500)
    expect(marks.labels.map((l) => l.text)).toEqual(['FR', 'JP'])
    expect(marks.dots).toHaveLength(3)
  })
})
