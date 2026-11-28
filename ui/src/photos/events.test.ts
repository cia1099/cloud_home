import { describe, expect, it } from 'vitest'
import { photoChange } from './events'

const file = (mime: string | null) => ({ id: 'f1', mime_type: mime })

describe('photoChange', () => {
  it('adds created and restored images, removes deleted ones, refetches updated ones', () => {
    expect(photoChange({ kind: 'created', file: file('image/jpeg'), parent_ids: [null] })).toEqual({ kind: 'added', id: 'f1' })
    expect(photoChange({ kind: 'restored', file: file('image/png') })).toEqual({ kind: 'added', id: 'f1' })
    expect(photoChange({ kind: 'deleted', file: file('image/gif') })).toEqual({ kind: 'removed', id: 'f1' })
    expect(photoChange({ kind: 'updated', file: file('image/webp') })).toEqual({ kind: 'changed', id: 'f1' })
  })

  it('ignores other files, purges and malformed events', () => {
    expect(photoChange({ kind: 'created', file: file('video/mp4') })).toBeNull()
    expect(photoChange({ kind: 'created', file: file(null) })).toBeNull()
    expect(photoChange({ kind: 'purged', file: file('image/jpeg') })).toBeNull()
    expect(photoChange('nonsense')).toBeNull()
    expect(photoChange(null)).toBeNull()
  })

  it('refreshes when the event names no file', () => {
    expect(photoChange({ kind: 'purged', file: null, parent_ids: [] })).toEqual({ kind: 'refresh' })
  })
})
