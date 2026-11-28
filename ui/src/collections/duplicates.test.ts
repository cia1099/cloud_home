import { describe, expect, it } from 'vitest'
import type { DuplicateGroup } from '../api/collections'
import { testPhoto } from '../photos/testPhoto'
import { defaultKeep, discards, groupKey, inPhotosFolder, othersOf } from './duplicates'

const group = (...folders: string[]): DuplicateGroup => ({
  size_bytes: 10,
  wasted_bytes: 10 * (folders.length - 1),
  items: folders.map((folder_path, i) => testPhoto({ id: `${folders.join('-')}#${i}`, folder_path })),
})

describe('duplicate groups', () => {
  it('keeps the oldest copy unless one is in the Photos folder', () => {
    const plain = group('Trips', 'Backup')
    expect(defaultKeep(plain)).toBe(plain.items[0].id)
    const photos = group('Trips', 'Photos/2026/11')
    expect(defaultKeep(photos)).toBe(photos.items[1].id)
  })

  it('recognizes the Photos folder and its subfolders but not look-alikes', () => {
    expect(inPhotosFolder({ folder_path: 'Photos' })).toBe(true)
    expect(inPhotosFolder({ folder_path: 'Photos/2026' })).toBe(true)
    expect(inPhotosFolder({ folder_path: 'PhotosOld' })).toBe(false)
    expect(inPhotosFolder({ folder_path: '' })).toBe(false)
  })

  it('moves every copy but the chosen one, group by group', () => {
    const a = group('A', 'B', 'C')
    const b = group('D', 'E')
    expect(othersOf(a, a.items[1].id).map((p) => p.folder_path)).toEqual(['A', 'C'])
    expect(discards([a, b], { [groupKey(a)]: a.items[2].id }).map((p) => p.folder_path)).toEqual(['A', 'B', 'E'])
  })
})
