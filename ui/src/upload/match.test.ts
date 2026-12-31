import { describe, expect, it } from 'vitest'
import type { FileItem } from '../api/files'
import { matchFiles, matchFolder } from './match'

let id = 0
const item = (name: string, size = 1, file_type: 'file' | 'folder' = 'file'): FileItem => ({ id: `i${++id}`, name, size_bytes: size, file_type, mime_type: null, parent_id: null, color: null, created_at: '', updated_at: '' })
const folder = (name: string) => item(name, 0, 'folder')

/** The names on the box that answer for the dropped files, `name:size` each. */
function there(box: FileItem[], dropped: string[]): (string | null)[] {
  const files = dropped.map((entry) => ({ name: entry.slice(0, entry.lastIndexOf(':')), size: Number(entry.slice(entry.lastIndexOf(':') + 1)) }))
  return matchFiles(box, files, new Set(files.map((f) => f.name.normalize('NFC').trim())), new Set()).map((match) => match?.name ?? null)
}

describe('files already there', () => {
  it('needs the same name and size, case-sensitive', () => {
    const box = [item('a.txt', 5), item('B.txt', 5)]
    expect(there(box, ['a.txt:5', 'a.txt:6', 'b.txt:5', 'c.txt:5'])).toEqual(['a.txt', null, null, null])
  })

  it('compares composed and decomposed names, and trims', () => {
    expect(there([item('é.txt'.normalize('NFC'))], [`${'é.txt'.normalize('NFD')}:1`])).toHaveLength(1)
    expect(there([item('é.txt'.normalize('NFC'))], [`${'é.txt'.normalize('NFD')}:1`])[0]).not.toBeNull()
    expect(there([item('x.txt')], [' x.txt :1'])[0]).toBe('x.txt')
  })

  it('finds the numbered copy a run before made for another size', () => {
    const box = [item('budget.xlsx', 1), item('budget(1).xlsx', 7)]
    expect(there(box, ['budget.xlsx:7'])).toEqual(['budget(1).xlsx'])
    expect(there(box, ['budget.xlsx:8'])).toEqual([null])
    expect(there([item('.env', 1), item('.env(1)', 7), item('notes', 1), item('notes(2)', 7)], ['.env:7', 'notes:7'])).toEqual(['.env(1)', 'notes(2)'])
  })

  it('leaves a numbered name alone when the drop carries that name itself', () => {
    const box = [item('a.txt', 1), item('a(1).txt', 5)]
    // a(1).txt of the drop is not on the box (another size): the sibling still belongs to it, not to a.txt.
    expect(there(box, ['a.txt:5', 'a(1).txt:9'])).toEqual([null, null])
    expect(there(box, ['a.txt:5', 'a(1).txt:5'])).toEqual([null, 'a(1).txt'])
  })

  it('takes a numbered name only when the plain name is taken', () => {
    expect(there([item('a(1).txt', 5)], ['a.txt:5'])).toEqual([null])
  })

  it('lets each file of the box answer for one dropped file only', () => {
    expect(there([item('é.txt', 2)], [`${'é.txt'.normalize('NFC')}:2`, `${'é.txt'.normalize('NFD')}:2`])).toEqual(['é.txt', null])
  })

  it('never takes a folder for a file', () => {
    expect(there([item('a', 0, 'folder')], ['a:0'])).toEqual([null])
  })
})

describe('folder to merge into', () => {
  it('uses the folder of this name, whatever else is numbered', () => {
    const box = [folder('Work(1)'), folder('Work')]
    expect(matchFolder(box, 'Work', new Set(['Work']))?.name).toBe('Work')
    expect(matchFolder(box, 'work', new Set(['work']))).toBeNull()
  })

  it('finds the numbered folder made because a file has the name', () => {
    const box = [item('Work'), folder('Work(1)')]
    expect(matchFolder(box, 'Work', new Set(['Work']))?.name).toBe('Work(1)')
    expect(matchFolder(box, 'Work', new Set(['Work', 'Work(1)']))).toBeNull()
    expect(matchFolder([folder('Work(1)')], 'Work', new Set(['Work']))).toBeNull()
  })
})
