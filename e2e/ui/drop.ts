// A folder dropped onto the page. Playwright cannot drag a folder in from the desktop, so a `drop` event is sent whose
// items answer `webkitGetAsEntry` with made-up entries around real `File` objects. The app's reading of the entries, the
// comparison with the box and the uploads are real.
import type { Page } from 'playwright-core'

interface Dropped {
  /** A folder ends in a slash. */
  path: string
  /** The file's content in base64. */
  content: string
}

export async function dropFiles(page: Page, files: Dropped[], modified: number): Promise<void> {
  await page.evaluate(
    ({ files, modified }) => {
      interface Node {
        name: string
        file?: File
        children: Node[]
      }
      const root: Node = { name: '', children: [] }
      const folders = new Map<Node, Map<string, Node>>()
      for (const { path, content } of files) {
        const parts = path.split('/')
        const last = parts.pop()!
        let here = root
        for (const part of parts) {
          const inside = folders.get(here) ?? folders.set(here, new Map()).get(here)!
          let next = inside.get(part)
          if (!next) {
            here.children.push((next = { name: part, children: [] }))
            inside.set(part, next)
          }
          here = next
        }
        const type = /\.jpg$/i.test(last) ? 'image/jpeg' : /\.mp4$/i.test(last) ? 'video/mp4' : ''
        if (last) here.children.push({ name: last, file: new File([Uint8Array.from(atob(content), (c) => c.charCodeAt(0))], last, { lastModified: modified, type }), children: [] })
      }
      const entry = (node: Node): unknown => ({
        name: node.name,
        isFile: !!node.file,
        isDirectory: !node.file,
        file: (done: (file: File) => void) => done(node.file!),
        createReader: () => {
          let at = 0
          return { readEntries: (done: (batch: unknown[]) => void) => done(node.children.slice(at, (at += 100)).map(entry)) }
        },
      })
      const items = root.children.map((node) => ({ kind: 'file', webkitGetAsEntry: () => entry(node), getAsFile: () => node.file ?? null }))
      const event = new Event('drop', { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'dataTransfer', { value: { types: ['Files'], items } })
      document.querySelector('.fpage h1')!.dispatchEvent(event)
    },
    { files, modified },
  )
}

/** `path` or `path:bytes` of zeros. */
export const dropFolder = (page: Page, paths: string[], modified = Date.UTC(2019, 2, 5, 12)) =>
  dropFiles(
    page,
    paths.map((path) => {
      const [at, size = '4'] = path.split(':')
      return { path: at, content: Buffer.alloc(Number(size)).toString('base64') }
    }),
    modified,
  )

/**
 * Holds every upload for `ms` before it is sent. In the page, not with `page.route`: WebKit loses the file's bytes of a
 * request that is intercepted and passed on.
 */
export const slowUploads = (page: Page, ms: number) =>
  page.evaluate((ms) => {
    const { send, abort } = XMLHttpRequest.prototype
    const held = new WeakMap<XMLHttpRequest, number>()
    XMLHttpRequest.prototype.send = function (body) {
      if (!(body instanceof FormData)) return send.call(this, body)
      held.set(this, window.setTimeout(() => (held.delete(this), send.call(this, body)), ms))
    }
    XMLHttpRequest.prototype.abort = function () {
      if (!held.has(this)) return abort.call(this)
      window.clearTimeout(held.get(this))
      held.delete(this)
      this.dispatchEvent(new ProgressEvent('abort'))
    }
  }, ms)
