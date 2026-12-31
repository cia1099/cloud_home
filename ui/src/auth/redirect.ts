import { landingPath } from '../shell/mode'

/** What RequireAuth hands to sign-in: the page that was asked for, and the account that was there when it was. */
export interface AskedFor {
  from: string
  account: string | null
}

/** The addresses that are the same for everybody. Any other one may name something of an account (a folder, an album, a search). */
const FIXED_PAGE = /^\/(files|shared(\?tab=with)?|trash|storage|settings(\/(devices|media|chat(\/[a-z]+)?))?|admin|update|photos(\/(albums|explore|library(\/(favorites|hidden|duplicates|largest))?))?)\/?$/

/**
 * Where to go after signing in: the page asked for, else the last screen used. When another account was there as the page
 * was asked for, only a fixed address is opened.
 */
export function redirectTarget(state: unknown, account: string): string {
  const asked = state as Partial<AskedFor> | null
  const from = asked?.from
  const theirs = asked?.account && asked.account !== account
  if (typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') && (!theirs || FIXED_PAGE.test(from))) return from
  return landingPath()
}
