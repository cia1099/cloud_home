import { describe, expect, it } from 'vitest'
import type { DuplicateGroup } from '../api/collections'
import { testPhoto } from '../photos/testPhoto'
import { allChosen, discards, groupKey, othersOf } from './duplicates'

const group = (...folders: string[]): DuplicateGroup => ({
  size_bytes: 10,
  wasted_bytes: 10 * (folders.length - 1),
  items: folders.map((folder_path, i) => testPhoto({ id: `${folders.join('-')}#${i}`, folder_path })),
})

describe('duplicate groups', () => {
  it('has no default keeper: every group needs a choice', () => {
    const a = group('A', 'B')
    const b = group('C', 'D')
    expect(allChosen([a, b], {})).toBe(false)
    expect(allChosen([a, b], { [groupKey(a)]: a.items[0].id })).toBe(false)
    expect(allChosen([a, b], { [groupKey(a)]: a.items[0].id, [groupKey(b)]: b.items[1].id })).toBe(true)
  })

  it('moves every copy but the chosen one, group by group', () => {
    const a = group('A', 'B', 'C')
    const b = group('D', 'E')
    expect(othersOf(a, a.items[1].id).map((p) => p.folder_path)).toEqual(['A', 'C'])
    expect(discards([a, b], { [groupKey(a)]: a.items[2].id, [groupKey(b)]: b.items[0].id }).map((p) => p.folder_path)).toEqual(['A', 'B', 'E'])
  })
})
