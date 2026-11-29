import { CATEGORIES, type Category, type PhotoFilter } from '../api/photos'

export const EXPLORE_KINDS = ['category', 'place', 'camera', 'folder'] as const
export type ExploreKind = (typeof EXPLORE_KINDS)[number]

export const isExploreKind = (value: string | undefined): value is ExploreKind => EXPLORE_KINDS.some((kind) => kind === value)
export const isCategory = (value: string): value is Category => (CATEGORIES as readonly string[]).includes(value)

/** `/photos/explore/:kind/:name` with the name url-encoded (a folder's name is its path). */
export const explorePath = (kind: ExploreKind, name: string): string => `/photos/explore/${kind}/${encodeURIComponent(name)}`
export const exploreFolderPath = (path: string): string => explorePath('folder', path)

/** The photo filter a filtered Explore page shows; null when the name is not valid for its kind (an unknown category, a folder with no id). */
export function exploreFilter(kind: ExploreKind, name: string, folderId: string | null): PhotoFilter | null {
  switch (kind) {
    case 'category':
      return isCategory(name) ? { category: name } : null
    case 'place':
      return { place: name }
    case 'camera':
      return { camera: name }
    case 'folder':
      return folderId ? { folder: folderId } : null
  }
}
