export type Mode = 'drive' | 'photos'

const MODE_KEY = 'ch.mode'
const LAST_KEY = (mode: Mode) => `ch.last.${mode}`
const HOME: Record<Mode, string> = { drive: '/files', photos: '/photos' }

/** The mode a route belongs to: everything under `/photos` is Photos, the rest is Drive. */
export const modeOf = (pathname: string): Mode => (pathname === '/photos' || pathname.startsWith('/photos/') ? 'photos' : 'drive')

/** Remembers, per device, the mode in use and the last screen of it (the lightbox and file selections are not screens). */
export function rememberRoute(pathname: string): void {
  const mode = modeOf(pathname)
  localStorage.setItem(MODE_KEY, mode)
  localStorage.setItem(LAST_KEY(mode), mode === 'photos' ? HOME.photos : pathname)
}

/** The last screen of a mode, or its home. */
export function lastPath(mode: Mode): string {
  return localStorage.getItem(LAST_KEY(mode)) ?? HOME[mode]
}

/** Where `/` and a fresh sign-in land: the last screen of the mode used last. */
export function landingPath(): string {
  return lastPath(localStorage.getItem(MODE_KEY) === 'photos' ? 'photos' : 'drive')
}
