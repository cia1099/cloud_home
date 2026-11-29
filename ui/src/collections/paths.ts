/** The page of one album. */
export const albumPath = (id: string): string => `/photos/albums/${encodeURIComponent(id)}`
