import { describe, expect, it } from 'vitest'
import { groupByMonth, monthPath, onlyImages } from './upload'

const pick = (name: string, type: string, lastModified = 0) => ({ file: { name, type, lastModified } as File, dirs: [] })

describe('onlyImages', () => {
  it('keeps images and counts the rest', () => {
    const result = onlyImages([pick('a.jpg', 'image/jpeg'), pick('b.pdf', 'application/pdf'), pick('c.heic', 'image/heic'), pick('d', '')])
    expect(result.images.map((p) => p.file.name)).toEqual(['a.jpg', 'c.heic'])
    expect(result.skipped).toBe(2)
  })
})

describe('monthPath', () => {
  it('writes the UTC year and zero-padded month', () => {
    expect(monthPath(Date.UTC(2026, 10, 3))).toBe('2026/11')
    expect(monthPath(Date.UTC(2026, 0, 31, 23, 59))).toBe('2026/01')
  })

  it('groups images by month in the order they first appear', () => {
    const groups = groupByMonth([pick('a', 'image/jpeg', Date.UTC(2026, 10, 1)), pick('b', 'image/jpeg', Date.UTC(2026, 9, 1)), pick('c', 'image/jpeg', Date.UTC(2026, 10, 9))])
    expect([...groups.keys()]).toEqual(['2026/11', '2026/10'])
    expect(groups.get('2026/11')?.map((p) => p.file.name)).toEqual(['a', 'c'])
  })
})
