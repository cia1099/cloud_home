import { countryName } from '../photos/sections'

/** Decimal degrees with N/S and E/W, as in the lightbox: `48.8566° N, 2.3522° E`. */
export function formatCoords(lat: number, lng: number, tag: string): string {
  const degrees = new Intl.NumberFormat(tag, { minimumFractionDigits: 4, maximumFractionDigits: 4 })
  return `${degrees.format(Math.abs(lat))}° ${lat < 0 ? 'S' : 'N'}, ${degrees.format(Math.abs(lng))}° ${lng < 0 ? 'W' : 'E'}`
}

/** A place string `Paris, FR` as the city and the country's name in the interface language. */
export function splitPlace(place: string, tag: string): { city: string; country: string } {
  const at = place.lastIndexOf(', ')
  return at < 0 ? { city: place, country: '' } : { city: place.slice(0, at), country: countryName(place.slice(at + 2), tag) }
}
