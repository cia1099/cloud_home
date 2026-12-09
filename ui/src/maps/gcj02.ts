// WGS-84 <-> GCJ-02 for the places that are not photos (a click on the map, a Directions destination). Photos arrive
// with the server's own GCJ-02 pair; this is the same public approximation, applied only inside mainland China
// (never Hong Kong, Macau or Taiwan), as the design asks (design/photos-map-spec.md section 7).
import type { LatLng } from './mercator'

const A = 6378245
const EE = 0.00669342162296594323

/** A rough outline of mainland China as [lng, lat], clockwise from the far west; Hainan is a box of its own. */
const MAINLAND: readonly (readonly [number, number])[] = [
  [73.5, 39.5], [74.5, 37.2], [75.5, 35.5], [78.5, 34], [79.5, 32.5], [78.5, 31], [81, 30.2], [84, 28.5], [88, 27.8], [92, 27.8], [94.5, 29], [96.5, 28.2],
  [98.7, 27.3], [98.5, 24], [99.5, 22.2], [101.5, 21.2], [102.5, 22.5], [105.5, 23], [106.7, 22], [108, 21.5], [110.4, 20.3], [112, 21.7], [116.5, 22.8],
  [118.5, 24.5], [119.7, 25.7], [120.7, 27.5], [121.9, 29.5], [121.9, 30.9], [121.1, 32.2], [120.3, 34.2], [119.3, 35.1], [120.8, 36.5], [122.5, 37.2],
  [119, 37.2], [118, 38.2], [117.7, 39], [119.2, 39.9], [121.1, 40.9], [122.3, 40.5], [124.2, 39.9], [124.4, 40.5], [126, 41.5], [128, 42], [129.5, 42.4],
  [130.6, 42.5], [131, 43.5], [131.3, 44.9], [133, 45], [134.5, 48.3], [132.5, 47.7], [130.5, 48.8], [127.5, 49.8], [125.5, 53.2], [122, 53.5], [120, 52.5],
  [118, 49.8], [116.5, 49.8], [115.5, 48.1], [119.8, 46.7], [117.4, 46.5], [113.5, 44.8], [111.9, 45.1], [111.5, 43.5], [107, 42.4], [105, 41.6],
  [97.5, 42.7], [96.4, 43.8], [95.3, 44.3], [91, 45], [90.5, 47.2], [87.8, 49.2], [85.5, 47], [83, 47.2], [82.5, 45.2], [80.3, 44.9], [80, 42.2], [77.5, 41],
]
const HAINAN = { south: 18.1, north: 20.2, west: 108.6, east: 111.1 }
/** Not converted although the outline above touches them: Hong Kong, Macau, Taiwan (with Matsu and Kinmen). */
const EXCLUDED = [
  { south: 22.1, north: 22.6, west: 113.5, east: 114.5 },
  { south: 21.8, north: 26.5, west: 119.8, east: 122.3 },
]

function inside(point: LatLng, ring: typeof MAINLAND): boolean {
  let hit = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > point.lat !== yj > point.lat && point.lng < ((xj - xi) * (point.lat - yi)) / (yj - yi) + xi) hit = !hit
  }
  return hit
}

const within = (p: LatLng, box: { south: number; north: number; west: number; east: number }) => p.lat >= box.south && p.lat <= box.north && p.lng >= box.west && p.lng <= box.east

/** True where AMap and Google's road map draw on GCJ-02. */
function inMainland(wgs: LatLng): boolean {
  return !EXCLUDED.some((box) => within(wgs, box)) && (inside(wgs, MAINLAND) || within(wgs, HAINAN))
}

function wave(x: number, y: number, k: 'lat' | 'lng'): number {
  const root = Math.sqrt(Math.abs(x))
  const base = k === 'lat' ? -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * root : 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * root
  const sines = (20 * Math.sin(6 * x * Math.PI) + 20 * Math.sin(2 * x * Math.PI)) * (2 / 3)
  if (k === 'lat') return base + sines + (20 * Math.sin(y * Math.PI) + 40 * Math.sin((y / 3) * Math.PI)) * (2 / 3) + (160 * Math.sin((y / 12) * Math.PI) + 320 * Math.sin((y * Math.PI) / 30)) * (2 / 3)
  return base + sines + (20 * Math.sin(x * Math.PI) + 40 * Math.sin((x / 3) * Math.PI)) * (2 / 3) + (150 * Math.sin((x / 12) * Math.PI) + 300 * Math.sin((x / 30) * Math.PI)) * (2 / 3)
}

function shift(p: LatLng): LatLng {
  const rad = (p.lat / 180) * Math.PI
  const magic = 1 - EE * Math.sin(rad) ** 2
  const root = Math.sqrt(magic)
  const dLat = (wave(p.lng - 105, p.lat - 35, 'lat') * 180) / (((A * (1 - EE)) / (magic * root)) * Math.PI)
  const dLng = (wave(p.lng - 105, p.lat - 35, 'lng') * 180) / ((A / root) * Math.cos(rad) * Math.PI)
  return { lat: p.lat + dLat, lng: p.lng + dLng }
}

/** Where a WGS-84 point is drawn on a provider's road map: GCJ-02 in mainland China, unchanged elsewhere. */
export function toRoad(wgs: LatLng): LatLng {
  return inMainland(wgs) ? shift(wgs) : wgs
}

/** The WGS-84 point behind a point of the road map (the inverse of `toRoad`, to well under a metre). */
export function fromRoad(road: LatLng): LatLng {
  if (!inMainland(road)) return road
  let guess = road
  for (let i = 0; i < 4; i++) {
    const drawn = shift(guess)
    guess = { lat: guess.lat - (drawn.lat - road.lat), lng: guess.lng - (drawn.lng - road.lng) }
  }
  return guess
}
