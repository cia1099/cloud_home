import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Markdown from 'react-markdown'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import { saveContent, type FileItem } from '../../api/files'
import { fitsLimit, isConflict, MAX_CONTENT_BYTES, utf8Length } from './editor'
import { rehypePlugins, remarkPlugins } from './pipeline'
import { relativeSegments, walk, type FolderIo } from './resolve'

const render = (source: string) => renderToStaticMarkup(createElement(Markdown, { remarkPlugins, rehypePlugins }, source))

describe('markdown pipeline', () => {
  it('renders the supported syntax', () => {
    const html = render(
      ['# Title', '', '- [x] done', '- [ ] todo', '', '| a | b |', '|---|---|', '| 1 | 2 |', '', '> quote', '', 'Note[^1]', '', '[^1]: the note', '', '```ts', 'const x = 1', '```', '', '$$', 'E=mc^2', '$$', '', 'inline $a^2$'].join('\n'),
    )
    // The footnote link and its target agree on the (single) prefixed id.
    expect(html).toContain('href="#user-content-fn-1"')
    expect(html).toContain('id="user-content-fn-1"')
    expect(html).toContain('<h1>Title</h1>')
    expect(html).toContain('type="checkbox"')
    expect(html).toContain('<table>')
    expect(html).toContain('<blockquote>')
    expect(html).toContain('data-footnotes')
    expect(html).toContain('hljs-keyword')
    expect(html).toContain('class="katex-display"')
    expect(html).toContain('class="katex"')
  })

  it('never emits scripts, event handlers or raw HTML', () => {
    const html = render('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n<iframe src="https://evil"></iframe>\n\n<div onclick="x()" style="color:red">hi</div>')
    expect(html).not.toMatch(/<script|<iframe|onerror|onclick|<img|style=/i)
  })

  it('drops unsafe URL schemes', () => {
    const html = render('[x](javascript:alert(1)) [y](data:text/html;base64,AAAA) ![z](javascript:alert(1)) [ok](https://example.com)')
    expect(html).not.toMatch(/javascript:/i)
    expect(html).not.toMatch(/data:text/i)
    expect(html).toContain('href="https://example.com"')
  })

  it('does not let KaTeX turn math into a link', () => {
    const html = render('$\\href{javascript:alert(1)}{x}$')
    expect(html).not.toMatch(/<a\b|href=/i)
  })
})

describe('relative paths', () => {
  it('splits only same-drive relative paths', () => {
    expect(relativeSegments('pic.png')).toEqual(['pic.png'])
    expect(relativeSegments('./img/a%20b.png?x=1#y')).toEqual(['img', 'a b.png'])
    expect(relativeSegments('../up.png')).toEqual(['..', 'up.png'])
    for (const bad of ['https://x/y.png', '//x/y.png', '/abs.png', '#top', 'mailto:a@b', 'javascript:1', '']) expect(relativeSegments(bad)).toBeNull()
  })

  const item = (id: string, name: string, file_type: 'file' | 'folder'): FileItem => ({ id, name, file_type, size_bytes: 1, mime_type: null, parent_id: null, color: null, created_at: '', updated_at: '' })
  const tree: Record<string, FileItem[]> = {
    root: [item('d1', 'img', 'folder'), item('f0', 'a.png', 'file')],
    d1: [item('f1', 'b.png', 'file')],
  }
  const parents: Record<string, string | null> = { d1: null }
  const io: FolderIo = {
    child: async (folder, name) => tree[folder ?? 'root']?.find((i) => i.name === name) ?? null,
    parent: async (folder) => parents[folder] ?? null,
  }

  it('walks into subfolders and back up', async () => {
    expect((await walk(io, null, ['a.png']))?.id).toBe('f0')
    expect((await walk(io, null, ['img', 'b.png']))?.id).toBe('f1')
    expect((await walk(io, 'd1', ['..', 'a.png']))?.id).toBe('f0')
  })

  it('finds nothing for missing entries, folders, or paths above the root', async () => {
    expect(await walk(io, null, ['nope.png'])).toBeNull()
    expect(await walk(io, null, ['img'])).toBeNull()
    expect(await walk(io, null, ['a.png', 'b.png'])).toBeNull()
    expect(await walk(io, null, ['..', 'a.png'])).toBeNull()
  })
})

describe('saving', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('sends the raw text with the quoted version in If-Match', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: { id: 'x', updated_at: 'next' } }), { status: 200 })))
    const next = await saveContent('a/b', '# héllo', '2026-01-01T00:00:00Z')
    expect(next.updated_at).toBe('next')
    const [url, init] = vi.mocked(fetch).mock.calls[0]
    expect(url).toBe('/api/v1/files/a%2Fb/content')
    expect(init?.method).toBe('PUT')
    expect(init?.body).toBe('# héllo')
    expect(init?.headers).toMatchObject({ 'If-Match': '"2026-01-01T00:00:00Z"', 'Content-Type': 'text/plain; charset=utf-8' })
  })

  it('reports a stale version as a conflict and keeps other failures apart', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { code: 'PRECONDITION_FAILED', message: 'x' } }), { status: 412 })))
    const failure = await saveContent('a', 't', 'old').catch((e: unknown) => e)
    expect(failure).toBeInstanceOf(ApiError)
    expect(isConflict(failure)).toBe(true)
    expect(isConflict(new ApiError(507, 'INSUFFICIENT_STORAGE', 'x'))).toBe(false)
    expect(isConflict(new Error('x'))).toBe(false)
  })

  it('checks the size limit in UTF-8 bytes', () => {
    expect(utf8Length('é')).toBe(2)
    expect(utf8Length('文')).toBe(3)
    expect(fitsLimit('a'.repeat(MAX_CONTENT_BYTES))).toBe(true)
    expect(fitsLimit('a'.repeat(MAX_CONTENT_BYTES - 1) + '文')).toBe(false)
  })
})
