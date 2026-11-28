import { beforeEach, describe, expect, it } from 'vitest'
import { landingPath, lastPath, modeOf, rememberRoute } from './mode'

const store = new Map<string, string>()
beforeEach(() => {
  store.clear()
  globalThis.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } as Storage
})

describe('modeOf', () => {
  it('puts /photos and its sub-routes in Photos mode and everything else in Drive mode', () => {
    expect(['/photos', '/photos/abc', '/files', '/files/x', '/trash', '/photosynthesis'].map(modeOf)).toEqual(['photos', 'photos', 'drive', 'drive', 'drive', 'drive'])
  })
})

describe('remembered routes', () => {
  it('lands on the last screen of the last mode, defaulting to Files', () => {
    expect(landingPath()).toBe('/files')
    rememberRoute('/trash')
    expect(landingPath()).toBe('/trash')
    rememberRoute('/photos/abc')
    expect(landingPath()).toBe('/photos')
    expect(lastPath('drive')).toBe('/trash')
  })
})
