import { landingPath } from '../shell/mode'

/** Where to go after signing in: the route that sent us to sign-in (set by RequireAuth), else the last screen used. */
export function redirectTarget(state: unknown): string {
  if (typeof state === 'object' && state !== null && 'from' in state) {
    const from = (state as { from: unknown }).from
    if (typeof from === 'string' && from.startsWith('/') && !from.startsWith('//')) return from
  }
  return landingPath()
}
