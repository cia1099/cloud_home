// "By Place": the photo wall laid out in sections of country bands and city groups (design/photos-map-spec.md section 2).
import type { PhotoFilter, Places, TimelineDay } from '../api/photos'
import type { DayGroup } from './timeline'

/** One block of the By Place wall. A country band is only a heading; its cities follow it. */
export type Section =
  | { key: string; kind: 'country'; country: string; count: number }
  | { key: string; kind: 'city'; country: string; name: string; place: string; count: number }
  | { key: typeof NO_LOCATION; kind: 'none'; count: number }

export const NO_LOCATION = 'none'

/** Countries and cities by photo count (the server's order), and No Location last; a band is left out of sight when it has no photos. */
export function buildSections(places: Places): Section[] {
  const sections: Section[] = []
  for (const country of places.countries) {
    if (country.count <= 0) continue
    sections.push({ key: `c:${country.country}`, kind: 'country', country: country.country, count: country.count })
    for (const city of country.cities) sections.push({ key: `p:${city.place}`, kind: 'city', country: country.country, name: city.name, place: city.place, count: city.count })
  }
  if (places.no_location && places.no_location.count > 0) sections.push({ key: NO_LOCATION, kind: 'none', count: places.no_location.count })
  return sections
}

/** The sections as the stream's buckets: a band holds no photos itself, so it counts 0 and takes the room of its heading only. */
export const sectionDays = (sections: readonly Section[]): TimelineDay[] => sections.map((s) => ({ date: s.key, count: s.kind === 'country' ? 0 : s.count }))

/** The sections as layout groups, one each (day grouping does not apply: a section's key is not a date). */
export const sectionGroups = (days: readonly TimelineDay[]): DayGroup[] => days.map((d) => ({ key: d.date, date: d.date, count: d.count, dates: [d.date] }))

/** The text of a section's header: the country, the city, or "No Location". */
export function sectionTitle(section: Section, tag: string, noLocation: string): string {
  return section.kind === 'none' ? noLocation : section.kind === 'country' ? countryName(section.country, tag) : section.name
}

/** What to ask `GET /photos` for the photos of a section; null for a band. */
export function sectionFilter(section: Section): PhotoFilter | null {
  if (section.kind === 'city') return { place: section.place }
  if (section.kind === 'none') return { no_place: true }
  return null
}

/** The country's name in the interface language; the code itself when the browser does not know it. */
export function countryName(code: string, tag: string): string {
  try {
    return new Intl.DisplayNames(tag, { type: 'region' }).of(code) ?? code
  } catch {
    return code
  }
}
