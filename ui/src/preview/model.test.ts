import { describe, expect, it } from 'vitest'
import { currentPage, galleryOf, mediaKind, neighbor, stepZoom, stripWindow, swipeDelta, ZOOM_MAX, ZOOM_MIN } from './model'

const file = (id: string, name: string, mime: string | null) => ({ id, name, file_type: 'file' as const, mime_type: mime })
const items = [
  file('a', 'a.jpg', 'image/jpeg'),
  file('doc', 'n.txt', 'text/plain'),
  file('b', 'b.png', 'image/png'),
  file('song', 's.mp3', 'audio/mpeg'),
  file('c', 'c.webp', 'image/webp'),
  { id: 'dir', name: 'dir', file_type: 'folder' as const, mime_type: null },
]

describe('preview model', () => {
  it('classifies previewable files', () => {
    expect(items.map(mediaKind)).toEqual(['image', null, 'image', 'audio', 'image', null])
    expect(mediaKind(file('v', 'v.mp4', 'video/mp4'))).toBe('video')
    expect(mediaKind(file('m', 'README.MD', 'text/markdown'))).toBe('markdown')
    expect(mediaKind(file('m', 'notes.markdown', null))).toBe('markdown')
    expect(mediaKind({ id: 'f', name: 'x.md', file_type: 'folder', mime_type: null })).toBeNull()
  })

  it('galleries the files of the same kind, in display order', () => {
    expect(galleryOf(items, items[2]).map((i) => i.id)).toEqual(['a', 'b', 'c'])
    expect(galleryOf(items, items[3]).map((i) => i.id)).toEqual(['song'])
    expect(galleryOf([...items, file('song2', 't.flac', 'audio/flac')], items[3]).map((i) => i.id)).toEqual(['song', 'song2'])
  })

  it('steps through ids and wraps around', () => {
    const ids = ['a', 'b', 'c']
    expect(neighbor(ids, 'a', 1)).toBe('b')
    expect(neighbor(ids, 'c', 1)).toBe('a')
    expect(neighbor(ids, 'a', -1)).toBe('c')
    expect(neighbor(['a'], 'a', 1)).toBeNull()
    expect(neighbor(ids, 'zzz', 1)).toBeNull()
  })

  it('reads swipes', () => {
    expect(swipeDelta(-80, 5)).toBe(1)
    expect(swipeDelta(80, -5)).toBe(-1)
    expect(swipeDelta(30, 0)).toBeNull()
    expect(swipeDelta(60, 120)).toBeNull()
  })

  it('windows the thumbnail strip', () => {
    expect(stripWindow(1000, 500, 10)).toEqual({ from: 490, to: 511 })
    expect(stripWindow(1000, 0, 10)).toEqual({ from: 0, to: 21 })
    expect(stripWindow(1000, 999, 10)).toEqual({ from: 979, to: 1000 })
    expect(stripWindow(5, 2, 10)).toEqual({ from: 0, to: 5 })
  })

  it('previews PDFs by mime type or extension, one at a time', () => {
    expect(mediaKind(file('p', 'paper.pdf', 'application/pdf'))).toBe('pdf')
    expect(mediaKind(file('q', 'x.txt', 'text/plain'))).toBeNull()
    const pdfs = [file('p', 'a.pdf', 'application/pdf'), file('i', 'a.jpg', 'image/jpeg'), file('q', 'b.pdf', 'application/pdf')]
    expect(galleryOf(pdfs, pdfs[0]).map((i) => i.id)).toEqual(['p', 'q'])
  })

  it('zooms in steps within limits', () => {
    expect(stepZoom(1, 1)).toBe(1.25)
    expect(stepZoom(1, -1)).toBe(0.8)
    expect(stepZoom(ZOOM_MAX, 1)).toBe(ZOOM_MAX)
    expect(stepZoom(ZOOM_MIN, -1)).toBe(ZOOM_MIN)
  })

  it('finds the page under the reading line', () => {
    expect(currentPage([0, 800, 1600], 0)).toBe(1)
    expect(currentPage([0, 800, 1600], 900)).toBe(2)
    expect(currentPage([0, 800, 1600], 5000)).toBe(3)
    expect(currentPage([], 10)).toBe(1)
  })
})
