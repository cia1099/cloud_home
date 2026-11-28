import { describe, expect, it } from 'vitest'
import { exploreFilter, explorePath, isExploreKind } from './explore'

describe('explore routes', () => {
  it('url-encodes the name, including a folder path with slashes', () => {
    expect(explorePath('place', 'Paris, FR')).toBe('/photos/explore/place/Paris%2C%20FR')
    expect(explorePath('folder', 'Trips/2025')).toBe('/photos/explore/folder/Trips%2F2025')
  })

  it('builds the photo filter for each kind and rejects names that mean nothing', () => {
    expect(exploreFilter('category', 'screenshots', null)).toEqual({ category: 'screenshots' })
    expect(exploreFilter('category', 'nonsense', null)).toBeNull()
    expect(exploreFilter('camera', 'Canon EOS R5', null)).toEqual({ camera: 'Canon EOS R5' })
    expect(exploreFilter('folder', 'Trips', 'f1')).toEqual({ folder: 'f1' })
    expect(exploreFilter('folder', 'Trips', null)).toBeNull()
  })

  it('knows the four kinds', () => {
    expect(['category', 'place', 'camera', 'folder', 'x', undefined].map(isExploreKind)).toEqual([true, true, true, true, false, false])
  })
})
