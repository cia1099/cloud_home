import { describe, expect, it } from 'vitest'
import { catalogs, detectLocale, formatBytes, formatDate, formatDateOnly, joinSentences, LOCALES, pluralKey, translate } from './locale'
import { en } from './messages/en'

describe('catalogs', () => {
  const keys = Object.keys(en).sort()
  it.each(LOCALES)('%s has exactly the English keys', (locale) => {
    expect(Object.keys(catalogs[locale]).sort()).toEqual(keys)
  })
  it.each(LOCALES)('%s has no empty text and keeps the placeholders of English', (locale) => {
    for (const key of keys as (keyof typeof en)[]) {
      const text = catalogs[locale][key]
      expect(text.trim(), `${locale} ${key}`).not.toBe('')
      const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort()
      expect(placeholders(text), `${locale} ${key}`).toEqual(placeholders(en[key]))
    }
  })
})

describe('detectLocale', () => {
  it.each([
    [['zh-TW'], 'zh-Hant'],
    [['zh-HK'], 'zh-Hant'],
    [['zh-MO'], 'zh-Hant'],
    [['zh-Hant'], 'zh-Hant'],
    [['zh-Hant-CN'], 'zh-Hant'],
    [['zh-CN'], 'zh-Hans'],
    [['zh-SG'], 'zh-Hans'],
    [['zh-Hans'], 'zh-Hans'],
    [['zh'], 'zh-Hans'],
    [['en-US'], 'en'],
    [['fr-FR'], 'en'],
    [[], 'en'],
    [['fr-FR', 'zh-TW'], 'zh-Hant'],
  ] as const)('%j -> %s', (languages, expected) => {
    expect(detectLocale(languages)).toBe(expected)
  })
})

describe('translate', () => {
  it('fills placeholders and leaves unknown ones visible', () => {
    expect(translate('en', 'files.search.location', { path: 'Photos' })).toBe('In Photos')
    expect(translate('zh-Hant', 'files.search.results_for', {})).toBe('「{q}」的搜尋結果')
  })
})

describe('counts in messages', () => {
  it('are written as the chosen language writes numbers, and text is left alone', () => {
    for (const locale of LOCALES) expect(translate(locale, 'storage.files.other', { n: 48213 })).toContain('48,213')
    expect(translate('en', 'files.search.location', { path: '48213' })).toBe('In 48213')
  })
})

describe('pluralKey', () => {
  it('uses the singular form in English and one form in Chinese', () => {
    expect(pluralKey('en', 'files.selected', 1)).toBe('files.selected.one')
    expect(pluralKey('en', 'files.selected', 3)).toBe('files.selected.other')
    expect(pluralKey('zh-Hans', 'files.selected', 1)).toBe('files.selected.other')
  })
})

describe('formatDate', () => {
  it('formats in the locale and tolerates bad input', () => {
    expect(formatDate('en', '2026-11-27T15:04:00Z')).toMatch(/2026/)
    expect(formatDate('zh-Hant', '2026-11-27T15:04:00Z')).toMatch(/2026/)
    expect(formatDate('en', 'nope')).toBe('')
  })
})

describe('formatBytes', () => {
  it('uses decimal units and the locale number format', () => {
    expect(formatBytes('en', 0)).toBe('0 bytes')
    expect(formatBytes('en', 1)).toBe('1 byte')
    expect(formatBytes('en', 10)).toBe('10 bytes')
    expect(formatBytes('en', 11)).toBe('11 bytes')
    expect(formatBytes('en', 1_500_000)).toBe('1.5 MB')
    expect(formatBytes('en', 3_600_000_000)).toBe('3.6 GB')
    expect(formatBytes('zh-Hans', 2_000_000_000)).toMatch(/^2\s?GB$/)
  })
})

describe('joinSentences and formatDateOnly', () => {
  it('puts a space between sentences in English and none in Chinese', () => {
    expect(joinSentences('en', ['One.', 'Two.', ''])).toBe('One. Two.')
    expect(joinSentences('zh-Hans', ['一。', '二。'])).toBe('一。二。')
    expect(joinSentences('zh-Hant', ['一。', '二。'])).toBe('一。二。')
  })
  it('leaves the time out', () => {
    expect(formatDateOnly('en', '2026-12-08T18:00:00Z')).toMatch(/^Dec (8|9), 2026$/)
  })
})
