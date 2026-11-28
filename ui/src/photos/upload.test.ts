import { describe, expect, it } from 'vitest'
import { onlyImages } from './upload'

const pick = (name: string, type: string) => ({ file: { name, type } as File, dirs: [] })

describe('onlyImages', () => {
  it('keeps images and counts the rest', () => {
    const result = onlyImages([pick('a.jpg', 'image/jpeg'), pick('b.pdf', 'application/pdf'), pick('c.heic', 'image/heic'), pick('d', '')])
    expect(result.images.map((p) => p.file.name)).toEqual(['a.jpg', 'c.heic'])
    expect(result.skipped).toBe(2)
  })
})
