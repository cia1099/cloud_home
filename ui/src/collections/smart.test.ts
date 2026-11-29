import { describe, expect, it } from 'vitest'
import { canSave, datesReversed, draftOf, EMPTY_DRAFT, filterOf, hasCondition } from './smart'

describe('smart album draft', () => {
  it('turns the form into the saved filter without empty fields', () => {
    expect(filterOf({ ...EMPTY_DRAFT, name: 'A', camera: 'Canon EOS R5', favorite: true, from: '2026-01-01' })).toEqual({ from: '2026-01-01', camera: 'Canon EOS R5', favorite: true })
    expect(filterOf({ ...EMPTY_DRAFT, category: 'not-a-category' })).toEqual({})
    expect(hasCondition(filterOf(EMPTY_DRAFT))).toBe(false)
  })

  it('round-trips a saved filter', () => {
    const filter = { place: 'Paris, FR', category: 'panoramas', folder: 'f1' } as const
    expect(filterOf(draftOf('Paris', filter))).toEqual(filter)
    expect(draftOf('Paris', null)).toEqual({ ...EMPTY_DRAFT, name: 'Paris' })
  })

  it('needs a name, a condition and dates in order before it can be saved', () => {
    const ok = { ...EMPTY_DRAFT, name: 'Trips', camera: 'X' }
    expect(canSave(ok)).toBe(true)
    expect(canSave({ ...ok, name: '  ' })).toBe(false)
    expect(canSave({ ...EMPTY_DRAFT, name: 'Trips' })).toBe(false)
    expect(canSave({ ...ok, from: '2026-05-02', to: '2026-05-01' })).toBe(false)
    expect(datesReversed({ ...ok, from: '2026-05-01', to: '2026-05-01' })).toBe(false)
  })
})
