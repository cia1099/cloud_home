import { describe, expect, test } from 'vitest'
import { ApiError } from '../api/client'
import type { FileItem } from '../api/files'
import { moveAll, verdictFor, type DragSession } from './dnd'

const item = (id: string, file_type: FileItem['file_type'] = 'file'): FileItem => ({
  id,
  name: id,
  file_type,
  size_bytes: 0,
  mime_type: null,
  parent_id: 'cur',
  color: null,
  created_at: '',
  updated_at: '',
})

describe('verdictFor', () => {
  const session: DragSession = { items: [item('a'), item('dir', 'folder')], from: 'cur' }
  test('another folder, an ancestor and the root accept the drop', () => {
    expect(verdictFor(session, 'other')).toBe('ok')
    expect(verdictFor(session, 'parent')).toBe('ok')
    expect(verdictFor(session, null)).toBe('ok')
  })
  test('a dragged folder cannot go into itself', () => expect(verdictFor(session, 'dir')).toBe('self'))
  test('the folder the items already sit in is refused', () => {
    expect(verdictFor(session, 'cur')).toBe('same')
    expect(verdictFor({ items: [item('a')], from: null }, null)).toBe('same')
  })
})

describe('moveAll', () => {
  test('reports moved, name clashes (409) and other failures, in the original order', async () => {
    const items = ['a', 'b', 'c', 'd'].map((id) => item(id))
    const out = await moveAll(items, async (i) => {
      if (i.id === 'b') throw new ApiError(409, 'CONFLICT', 'exists')
      if (i.id === 'c') throw new ApiError(500, 'INTERNAL', 'boom')
    })
    expect(out.moved.map((i) => i.id)).toEqual(['a', 'd'])
    expect(out.exists.map((i) => i.id)).toEqual(['b'])
    expect(out.failed.map((i) => i.id)).toEqual(['c'])
    expect((out.firstError as ApiError).status).toBe(500)
  })
  test('never runs more than two requests at once', async () => {
    let running = 0
    let peak = 0
    await moveAll(['a', 'b', 'c', 'd', 'e'].map((id) => item(id)), async () => {
      peak = Math.max(peak, ++running)
      await new Promise((r) => setTimeout(r, 5))
      running--
    })
    expect(peak).toBe(2)
  })
})
