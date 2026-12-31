import type { Collected } from '../upload/collect'

/** A made-up export: `path` → its text, or for photos and videos their size in bytes. */
export type Tree = Record<string, string | number>

export function collected(tree: Tree): Collected {
  const files = Object.entries(tree).map(([path, content]) => {
    const parts = path.split('/')
    const name = parts.pop()!
    const bytes = typeof content === 'number' ? 'x'.repeat(content) : content
    return { file: new File([bytes], name, { lastModified: Date.UTC(2024, 4, 5, 12) }), dirs: parts }
  })
  return { files, folders: [] }
}

/** Google's data file of one photo; `at` is an ISO time. */
export const data = (title: string, at: string, more: Record<string, unknown> = {}) => JSON.stringify({ title, photoTakenTime: { timestamp: String(Date.parse(at) / 1000) }, geoData: { latitude: 0, longitude: 0 }, ...more })

export const album = (title: string) => JSON.stringify({ title, access: 'protected' })
