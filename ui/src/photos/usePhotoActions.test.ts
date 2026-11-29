import { describe, expect, it } from 'vitest'
import { favoriteLeaves, hideLeaves } from './usePhotoActions'

describe('what leaves a wall', () => {
  it('removes a photo from Favorites only when it is unfavorited there', () => {
    expect(favoriteLeaves('favorites', false)).toBe(true)
    expect(favoriteLeaves('favorites', true)).toBe(false)
    expect(favoriteLeaves('library', false)).toBe(false)
  })

  it('removes hidden photos from every wall but albums and Hidden, and unhidden ones from Hidden', () => {
    expect(hideLeaves('library', true)).toBe(true)
    expect(hideLeaves('favorites', true)).toBe(true)
    expect(hideLeaves('album', true)).toBe(false)
    expect(hideLeaves('hidden', true)).toBe(false)
    expect(hideLeaves('hidden', false)).toBe(true)
    expect(hideLeaves('album', false)).toBe(false)
  })
})
