import { beforeEach, describe, expect, it } from 'vitest'
import { redirectTarget } from '../auth/redirect'
import { claimDevice, deviceAccount, landingPath, lastPath, modeOf, rememberRoute } from './mode'

const store = new Map<string, string>()
beforeEach(() => {
  store.clear()
  globalThis.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } as Storage
})

describe('modeOf', () => {
  it('puts /photos and its sub-routes in Photos mode and everything else in Drive mode', () => {
    expect(['/photos', '/photos/abc', '/files', '/files/x', '/trash', '/photosynthesis'].map(modeOf)).toEqual(['photos', 'photos', 'drive', 'drive', 'drive', 'drive'])
  })
})

describe('remembered routes', () => {
  it('lands on the last screen of the last mode, defaulting to Files', () => {
    claimDevice('a')
    expect(landingPath()).toBe('/files')
    rememberRoute('/trash', 'a')
    expect(landingPath()).toBe('/trash')
    rememberRoute('/photos/abc', 'a')
    expect(landingPath()).toBe('/photos')
    expect(lastPath('drive')).toBe('/trash')
  })
})

describe('another account on the same device (SI-17)', () => {
  const asked = (account: string | null) => ({ from: '/files/folder-of-a', account })

  beforeEach(() => {
    claimDevice('a')
    rememberRoute('/files/folder-of-a', 'a')
    store.set('photos.map', 'where a looked')
  })

  it('the same account signing in again goes on where it was', () => {
    claimDevice('a')
    expect(landingPath()).toBe('/files/folder-of-a')
    expect(redirectTarget(asked('a'), 'a')).toBe('/files/folder-of-a')
    expect(store.has('photos.map')).toBe(true)
  })

  it('another account starts at Files, and nothing of the one before is kept', () => {
    claimDevice('b')
    expect(deviceAccount()).toBe('b')
    expect(redirectTarget(asked('a'), 'b')).toBe('/files')
    expect(redirectTarget(null, 'b')).toBe('/files')
    expect([...store.values()].join()).not.toMatch(/folder-of-a|where a looked/)
  })

  it('another account starts at Photos if that mode was used last', () => {
    rememberRoute('/photos', 'a')
    claimDevice('b')
    expect(redirectTarget(asked('a'), 'b')).toBe('/photos')
  })

  it('a tab still showing the account before does not add its folders to the new one', () => {
    claimDevice('b')
    rememberRoute('/files/another-of-a', 'a')
    expect(landingPath()).toBe('/files')
  })

  it('a page asked for where nobody had signed in yet is for whoever signs in', () => {
    expect(redirectTarget(asked(null), 'b')).toBe('/files/folder-of-a')
  })
})
