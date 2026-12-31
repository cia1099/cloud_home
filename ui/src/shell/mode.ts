import { forgetCamera } from '../maps/camera'

export type Mode = 'drive' | 'photos'

const MODE_KEY = 'ch.mode'
const ACCOUNT_KEY = 'ch.account'
/** Photos has no screens to go back to, so only Drive's last one is kept. */
const LAST_DRIVE_KEY = 'ch.last.drive'
const HOME: Record<Mode, string> = { drive: '/files', photos: '/photos' }

/** The mode a route belongs to: everything under `/photos` is Photos, the rest is Drive. */
export const modeOf = (pathname: string): Mode => (pathname === '/photos' || pathname.startsWith('/photos/') ? 'photos' : 'drive')

/** The account signed in last on this device. */
export const deviceAccount = (): string | null => localStorage.getItem(ACCOUNT_KEY)

/** The next start is the home of the mode used last. */
export const forgetLastScreen = (): void => localStorage.removeItem(LAST_DRIVE_KEY)

/** Notes who is signed in. Where somebody else was (their folder, their spot on the map) is forgotten. */
export function claimDevice(account: string): void {
  if (deviceAccount() === account) return
  forgetLastScreen()
  forgetCamera()
  localStorage.setItem(ACCOUNT_KEY, account)
}

/**
 * Remembers the mode in use, per device, and the last screen of Drive, per account (the lightbox and file selections are
 * not screens). A tab still showing the account before does not add its screens to the new one.
 */
export function rememberRoute(pathname: string, account: string): void {
  const mode = modeOf(pathname)
  localStorage.setItem(MODE_KEY, mode)
  if (mode === 'drive' && deviceAccount() === account) localStorage.setItem(LAST_DRIVE_KEY, pathname)
}

/** The last screen of a mode, or its home. */
export function lastPath(mode: Mode): string {
  return (mode === 'drive' && localStorage.getItem(LAST_DRIVE_KEY)) || HOME[mode]
}

/** Where `/` and a fresh sign-in land: the last screen of the mode used last. */
export function landingPath(): string {
  return lastPath(localStorage.getItem(MODE_KEY) === 'photos' ? 'photos' : 'drive')
}
