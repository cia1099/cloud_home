import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Places } from '../api/photos'
import { translate } from '../i18n/locale'
import { I18nContext, type I18n } from '../i18n/useI18n'
import { buildSections, countryName, sectionDays, sectionFilter, sectionGroups, sectionTitle } from './sections'
import { ViewControl } from './ViewControl'

const places: Places = {
  countries: [
    { country: 'FR', count: 3, cities: [{ name: 'Paris', place: 'Paris, FR', count: 2 }, { name: 'Lyon', place: 'Lyon, FR', count: 1 }] },
    { country: 'JP', count: 1, cities: [{ name: 'Tokyo', place: 'Tokyo, JP', count: 1 }] },
  ],
  no_location: { count: 2 },
}

describe('By Place sections', () => {
  it('lays out country bands, their cities, and No Location last', () => {
    const sections = buildSections(places)
    expect(sections.map((s) => s.key)).toEqual(['c:FR', 'p:Paris, FR', 'p:Lyon, FR', 'c:JP', 'p:Tokyo, JP', 'none'])
    expect(sectionDays(sections).map((d) => d.count)).toEqual([0, 2, 1, 0, 1, 2])
    expect(sectionGroups(sectionDays(sections))[1]).toEqual({ key: 'p:Paris, FR', date: 'p:Paris, FR', count: 2, dates: ['p:Paris, FR'] })
  })

  it('has no No Location section when every photo has a place, and nothing at all for an empty library', () => {
    expect(buildSections({ ...places, no_location: null }).at(-1)?.key).toBe('p:Tokyo, JP')
    expect(buildSections({ countries: [], no_location: null })).toEqual([])
  })

  it('shows only No Location when no photo has GPS', () => {
    expect(buildSections({ countries: [], no_location: { count: 5 } }).map((s) => s.key)).toEqual(['none'])
  })

  it('asks for the photos of a city or of No Location; a band has none of its own', () => {
    const [band, paris, , , , none] = buildSections(places)
    expect(sectionFilter(band)).toBeNull()
    expect(sectionFilter(paris)).toEqual({ place: 'Paris, FR' })
    expect(sectionFilter(none)).toEqual({ no_place: true })
  })

  it('names countries in the interface language and falls back to the code', () => {
    expect(countryName('FR', 'en')).toBe('France')
    expect(countryName('FR', 'zh-Hans-CN')).toBe('法国')
    expect(countryName('FR', 'zh-Hant-TW')).toBe('法國')
    expect(countryName('not a code', 'en')).toBe('not a code')
    const [band, paris, , , , none] = buildSections(places)
    expect(sectionTitle(band, 'en', 'No Location')).toBe('France')
    expect(sectionTitle(paris, 'en', 'No Location')).toBe('Paris')
    expect(sectionTitle(none, 'en', 'No Location')).toBe('No Location')
  })
})

const i18n: I18n = { locale: 'en', setLocale: () => undefined, t: (key, params) => translate('en', key, params), bytes: String, date: String, shortDate: String, tn: (base) => base }
const render = (map: boolean) => renderToStaticMarkup(<I18nContext value={i18n}><ViewControl view="place" map={map} onChange={() => undefined} /></I18nContext>)

describe('ViewControl', () => {
  it('is a radio group of By Date, By Place and Map, with one tab stop on the chosen view', () => {
    const html = render(true)
    expect(html).toContain('role="radiogroup"')
    expect([...html.matchAll(/<button[^>]*>([^<]*)</g)].map((m) => m[1])).toEqual(['By Date', 'By Place', 'Map'])
    expect(html.match(/aria-checked="true"/g)).toHaveLength(1)
    expect(html.match(/tabindex="0"/g)).toHaveLength(1)
  })

  it('has no Map segment when no provider is configured', () => {
    expect([...render(false).matchAll(/<button[^>]*>([^<]*)</g)].map((m) => m[1])).toEqual(['By Date', 'By Place'])
  })
})
