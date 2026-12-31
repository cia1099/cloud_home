import { describe, expect, it } from 'vitest'
import { directoriesOf, fromInput, readDropped, type Dropped } from './collect'

const file = (name: string): FileSystemEntry => ({ name, isFile: true, isDirectory: false, file: (done: (f: File) => void) => done(new File(['x'], name)) }) as unknown as FileSystemEntry

/** A directory entry that hands its children out in batches of two, as browsers do in batches of 100. */
function folder(name: string, children: FileSystemEntry[]): FileSystemEntry {
  const createReader = () => {
    let at = 0
    return { readEntries: (done: (batch: FileSystemEntry[]) => void) => done(children.slice(at, (at += 2))) }
  }
  return { name, isFile: false, isDirectory: true, createReader } as unknown as FileSystemEntry
}

const drop = (...entries: FileSystemEntry[]): Dropped[] => entries.map((entry) => ({ entry, file: null }))
const signal = () => new AbortController().signal

describe('a drop', () => {
  it('reads every level, keeps empty folders and leaves system files out of folders', async () => {
    const tree = folder('D', [file('.DS_Store'), file('a'), file('Thumbs.db'), folder('empty', [file('desktop.ini'), file('Icon\r')]), folder('.tmp.drivedownload', [file('part')]), folder('sub', [file('b')])])
    const found = await readDropped(drop(tree, file('.DS_Store')), signal())
    expect(found.files.map((p) => [...p.dirs, p.file.name].join('/'))).toEqual(['D/a', 'D/sub/b', '.DS_Store'])
    expect(found.folders.map((path) => path.join('/'))).toEqual(['D', 'D/empty', 'D/sub'])
  })

  it('stops when told to', async () => {
    const controller = new AbortController()
    const reading = readDropped(drop(folder('D', [file('a'), file('b')])), controller.signal, () => controller.abort())
    await expect(reading).rejects.toThrow()
  })
})

describe('a picked folder', () => {
  it('derives folder paths from a relative path', () => {
    expect(directoriesOf('Photos/2024/a.jpg')).toEqual(['Photos', '2024'])
    expect(directoriesOf('a.jpg')).toEqual([])
    expect(directoriesOf('')).toEqual([])
  })

  it('lists its folders and leaves system files out', () => {
    const picked = (path: string) => Object.assign(new File(['x'], path.split('/').pop()!), { webkitRelativePath: path })
    const found = fromInput([picked('D/s/a'), picked('D/.DS_Store')] as unknown as FileList)
    expect(found.files.map((p) => p.file.name)).toEqual(['a'])
    expect(found.folders).toEqual([['D'], ['D', 's']])
  })
})
