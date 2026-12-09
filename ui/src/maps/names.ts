// The two names of a place (design/photos-map-spec.md section 12.3): the offline city and country from the server's
// own data, and the provider's address lookup that runs in the browser after a click.
import { useEffect, useState } from 'react'
import { fetchPhotoRange } from '../api/photos'
import type { Locale } from '../i18n/locale'
import type { LatLng } from './mercator'
import type { Geocoded, MapProvider } from './provider'

export type Address = { status: 'none' } | { status: 'loading' } | { status: 'ok'; found: Geocoded } | { status: 'failed' } | { status: 'offline' }

const LOOKUP_DELAY_MS = 250
/** One lookup per place and language for the session. */
const found = new Map<string, Geocoded>()
const keyOf = (provider: MapProvider, wgs: LatLng, lang: Locale) => `${provider.id}:${lang}:${wgs.lat.toFixed(5)},${wgs.lng.toFixed(5)}`

/**
 * The provider's name for `wgs`, or `none` without a provider (no provider set up, or maps switched off: nothing is
 * requested then). Starts after a short pause (fast clicks move on without asking), once per place, and again by
 * itself when the browser comes back online; `retry` asks once more.
 */
export function useAddress(provider: MapProvider | null, wgs: LatLng, lang: Locale, online: boolean): { address: Address; retry: () => void } {
  const [outcome, setOutcome] = useState<{ key: string; found: Geocoded | null } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const key = provider ? keyOf(provider, wgs, lang) : ''
  const cached = key ? found.get(key) : undefined

  useEffect(() => {
    if (!provider || cached || !online) return
    let alive = true
    const timer = window.setTimeout(() => {
      provider
        .load()
        .then(() => provider.reverseGeocode(wgs, lang))
        .then(
          (result) => {
            found.set(key, result)
            if (alive) setOutcome({ key, found: result })
          },
          () => alive && setOutcome({ key, found: null }),
        )
    }, LOOKUP_DELAY_MS)
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
    // `attempt` re-runs the lookup after a failure; `wgs` is covered by `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider, key, lang, online, cached, attempt])

  const retry = () => {
    setOutcome(null)
    setAttempt((n) => n + 1)
  }
  let address: Address
  if (!provider) address = { status: 'none' }
  else if (cached) address = { status: 'ok', found: cached }
  else if (!online) address = { status: 'offline' }
  else if (outcome?.key === key) address = outcome.found ? { status: 'ok', found: outcome.found } : { status: 'failed' }
  else address = { status: 'loading' }
  return { address, retry }
}

/** Where a photo is, as the server's `City, CC` string; null when it has no place. */
export interface PlaceSource {
  id: string
  day: string
  /** Known already (the open photo): nothing is fetched. */
  place?: string | null
}

// `GET /photos/map` carries no place, so the card asks for the photo's day once (backend gap, see the report).
const fetched = new Map<string, Promise<string | null>>()

function offlinePlaceOf(source: PlaceSource): Promise<string | null> {
  let pending = fetched.get(source.id)
  if (!pending) {
    pending = fetchPhotoRange({}, source.day, source.day).then((day) => day.find((photo) => photo.id === source.id)?.place ?? null)
    fetched.set(source.id, pending)
    pending.catch(() => fetched.delete(source.id))
  }
  return pending
}

/** The offline `City, CC` of a photo (what the server knows without any provider); null while unknown, or when it has none. */
export function useOfflinePlace(source: PlaceSource | null): string | null {
  const [loaded, setLoaded] = useState<{ id: string; place: string | null } | null>(null)
  const id = source?.id
  const day = source?.day
  const known = source?.place
  useEffect(() => {
    if (!id || !day || known !== undefined) return
    let alive = true
    offlinePlaceOf({ id, day }).then(
      (place) => alive && setLoaded({ id, place }),
      () => undefined, // stays nameless: the card shows "Selected Spot" and the coordinates
    )
    return () => {
      alive = false
    }
  }, [id, day, known])
  if (!source) return null
  return known !== undefined ? known : loaded && loaded.id === id ? loaded.place : null
}
