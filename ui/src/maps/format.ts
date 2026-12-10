import { countryName } from '../photos/sections'

/** Decimal degrees with N/S and E/W, as in the lightbox: `48.8566° N, 2.3522° E`. */
export function formatCoords(lat: number, lng: number, tag: string): string {
  const degrees = new Intl.NumberFormat(tag, { minimumFractionDigits: 4, maximumFractionDigits: 4 })
  return `${degrees.format(Math.abs(lat))}° ${lat < 0 ? 'S' : 'N'}, ${degrees.format(Math.abs(lng))}° ${lng < 0 ? 'W' : 'E'}`
}

/** The dates of `takenAt` (ISO strings) as one medium date or a range ("Oct 3 – 12, 2026"); null when there are none. UTC days, like the rest of Photos. */
export function dateRange(takenAt: readonly string[], tag: string): string | null {
  if (takenAt.length === 0) return null
  const times = takenAt.map((iso) => Date.parse(iso))
  const format = new Intl.DateTimeFormat(tag, { dateStyle: 'medium', timeZone: 'UTC' })
  const [from, to] = [Math.min(...times), Math.max(...times)]
  return format.format(from) === format.format(to) ? format.format(from) : format.formatRange(from, to)
}

/** The server's city name (`place_name`, already in the interface language) with the country of `place` (`Paris, FR`) named in it too. */
export function placeParts(place: string, placeName: string | null, tag: string): { city: string; country: string } {
  const at = place.lastIndexOf(', ')
  return { city: placeName ?? '', country: at < 0 ? '' : countryName(place.slice(at + 2), tag) }
}
