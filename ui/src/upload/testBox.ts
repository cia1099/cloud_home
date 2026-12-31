import { ApiError } from '../api/client'
import type { Album } from '../api/collections'
import type { FileItem } from '../api/files'
import type { Backend } from './store'

export interface Box extends Backend {
  /** Manual albums, newest first like the box lists them, with their members. */
  shelf: (Album & { members: Set<string> })[]
  favorites: Set<string>
  items: FileItem[]
  /** Uploads under way, in the order they started. */
  open: { name: string; finish: () => void; fail: (code: string) => void }[]
  started: string[]
  answers: 'ok' | 'drive' | 'gone'
  isOnline: boolean
  hold: boolean
}

/** A box in memory for the queue's tests: it numbers a taken name like the real one. With `hold`, uploads wait to be finished by the test. */
export function box(limit = 100): Box {
  let sequence = 0
  const add = (name: string, parent_id: string | null, file_type: 'file' | 'folder', size: number, type: string | null = null) => {
    const dot = file_type === 'folder' ? -1 : name.lastIndexOf('.')
    const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, '']
    let stored = name
    for (let n = 1; self.items.some((i) => i.parent_id === parent_id && i.name === stored); n++) stored = `${stem}(${n})${ext}`
    const item: FileItem = { id: `f${++sequence}`, name: stored, parent_id, file_type, size_bytes: size, mime_type: type, color: null, created_at: '', updated_at: '' }
    self.items.push(item)
    return item
  }
  /** What was uploaded, by the id it got; other items hold nothing a test compares. */
  const contents = new Map<string, File>()
  const self: Box = {
    items: [],
    open: [],
    started: [],
    answers: 'ok',
    isOnline: true,
    hold: false,
    list: async (parent) => self.items.filter((i) => i.parent_id === parent),
    createFolder: async (name, parent) => add(name, parent, 'folder', 0),
    sameContent: async (file, item) => (await contents.get(item.id)?.text()) === (await file.text()),
    upload: (file, parent, _progress, signal) =>
      new Promise((resolve, reject) => {
        self.started.push(file.name)
        const finish = () => {
          const item = add(file.name, parent, 'file', file.size, /\.(mp4|mov|mp)$/i.test(file.name) ? 'video/mp4' : /\.(jpe?g|heic)$/i.test(file.name) ? 'image/jpeg' : null)
          contents.set(item.id, file)
          resolve(item)
        }
        const fail = (code: string) => reject(new ApiError(code === 'NETWORK' ? 0 : 500, code, code))
        signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
        if (self.hold) self.open.push({ name: file.name, finish, fail })
        else finish()
      }),
    limit: async () => limit,
    probe: async () => self.answers,
    online: () => self.isOnline,
    shelf: [],
    favorites: new Set(),
    albums: async () => self.shelf,
    createAlbum: async (name) => {
      const album = { id: `a${++sequence}`, name, kind: 'album' as const, item_count: 0, cover_file_id: null, filter: null, members: new Set<string>() }
      self.shelf.unshift(album)
      return album
    },
    addToAlbum: async (id, ids) => ids.forEach((file) => self.shelf.find((album) => album.id === id)!.members.add(file)),
    addFavorites: async (ids) => ids.forEach((id) => self.favorites.add(id)),
  }
  return self
}
