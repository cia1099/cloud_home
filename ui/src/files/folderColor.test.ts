import { describe, expect, it } from 'vitest'
import { catalogs, LOCALES } from '../i18n/locale'
import { COLOR_NAME_KEY, FOLDER_COLORS, folderColorOf, sharedColor } from './folderColor'

describe('folderColorOf', () => {
  it('keeps palette ids and shows anything else as None, so a future colour never breaks the screen', () => {
    expect(folderColorOf('red')).toBe('red')
    expect(folderColorOf('teal')).toBeNull()
    expect(folderColorOf(null)).toBeNull()
    expect(folderColorOf(undefined)).toBeNull()
  })
})

describe('sharedColor', () => {
  it('is the common colour, None, or mixed', () => {
    expect(sharedColor([{ color: 'blue' }, { color: 'blue' }])).toBe('blue')
    expect(sharedColor([{ color: null }, { color: 'unknown' }])).toBeNull()
    expect(sharedColor([{ color: 'blue' }, { color: null }])).toBe('mixed')
  })
})

describe('colour names', () => {
  it.each(LOCALES)('%s names every colour and None with a different word, so colour is never the only signal', (locale) => {
    const names = [...FOLDER_COLORS, 'none' as const].map((id) => catalogs[locale][COLOR_NAME_KEY[id]])
    expect(new Set(names).size).toBe(names.length)
  })
})
