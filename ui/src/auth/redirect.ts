import { landingPath } from '../shell/mode'

/** What RequireAuth hands to sign-in: the page that was asked for, and the account that was there when it was. */
export interface AskedFor {
  from: string
  account: string | null
}

/** Where to go after signing in: the page asked for, unless another account was there then; else the last screen used. */
export function redirectTarget(state: unknown, account: string): string {
  const asked = state as Partial<AskedFor> | null
  const from = asked?.from
  const theirs = asked?.account && asked.account !== account
  if (typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') && !theirs) return from
  return landingPath()
}
