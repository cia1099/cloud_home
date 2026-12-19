import type { ProviderConfig } from '../api/maps'
import type { Locale } from '../i18n/locale'
import { roadBounds } from './area'
import { loadScript } from './loadScript'
import { toRoad } from './gcj02'
import { rejectionSignal, roadPosition, type MapProvider } from './provider'

// The few members of the Google Maps JavaScript API used here (the SDK ships no npm types we depend on).
interface GoogleMap {
  getCenter: () => { lat: () => number; lng: () => number } | undefined
  getZoom: () => number | undefined
  moveCamera: (camera: { center: { lat: number; lng: number }; zoom: number }) => void
  addListener: (event: 'idle', listener: () => void) => void
}

interface GoogleGeocoderResult {
  formatted_address: string
  address_components: { long_name: string; types: string[] }[]
}

interface GoogleNamespace {
  maps: {
    event: { trigger: (map: GoogleMap, event: 'resize') => void }
    importLibrary: {
      (name: 'maps'): Promise<{ Map: new (element: HTMLElement, options: Record<string, unknown>) => GoogleMap }>
      (name: 'geocoding'): Promise<{ Geocoder: new () => { geocode: (request: Record<string, unknown>) => Promise<{ results: GoogleGeocoderResult[] }> } }>
    }
  }
}

/** The most specific named part of a Google address, best first. */
const TITLE_TYPES = ['point_of_interest', 'premise', 'neighborhood', 'sublocality', 'route', 'locality']

const LANGUAGE: Record<Locale, string> = { en: 'en', 'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW' }
const MAX_ZOOM = 19

let sdk: Promise<GoogleNamespace> | null = null
const rejected = rejectionSignal()

/** The SDK's language is fixed by its first load; a later change of the interface language shows after a reload. */
function loadSdk(key: string, lang: Locale): Promise<GoogleNamespace> {
  // Google calls this global when the key is refused (referrer not allowed, API not enabled, billing); the map then stays grey.
  ;(window as unknown as { gm_authFailure?: () => void }).gm_authFailure = rejected.raise
  sdk ??= loadScript(`https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&loading=async&language=${LANGUAGE[lang]}`).then(
    () => (window as unknown as { google: GoogleNamespace }).google,
    (error: unknown) => {
      sdk = null
      throw error
    },
  )
  return sdk
}

export function googleProvider(config: ProviderConfig, lang: Locale): MapProvider {
  let namespace: GoogleNamespace | null = null
  return {
    id: 'google',
    maxZoom: MAX_ZOOM,
    position: roadPosition,
    bounds: roadBounds,
    onKeyRejected: rejected.listen,
    load: async () => {
      namespace = await loadSdk(config.api_key, lang)
    },
    reverseGeocode: async (wgs, lang) => {
      const road = toRoad(wgs)
      const { Geocoder } = (await namespace?.maps.importLibrary('geocoding')) ?? { Geocoder: null }
      if (!Geocoder) throw new Error('Google Maps is not loaded')
      const { results } = await new Geocoder().geocode({ location: { lat: road.lat, lng: road.lng }, language: LANGUAGE[lang] })
      const best = results[0]
      if (!best) throw new Error('no result')
      const title = TITLE_TYPES.map((type) => best.address_components.find((c) => c.types.includes(type))?.long_name).find(Boolean) ?? null
      return { title, address: best.formatted_address }
    },
    directionsUrl: (wgs) => {
      const { lat, lng } = toRoad(wgs)
      return `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lng.toFixed(6)}`
    },
    create: (element, { theme, view, interactive }) => {
      let ready: GoogleMap | null = null
      let current = view
      let settled: (() => void) | null = null
      let observer: ResizeObserver | null = null
      // The maps library is fetched on the first open, so the map is built some time after `create`; a handle destroyed meanwhile must not build one.
      let destroyed = false
      const hasRoom = () => element.clientWidth > 0 && element.clientHeight > 0
      void namespace?.maps.importLibrary('maps').then(({ Map }) => {
        if (destroyed) return
        const map = new Map(element, {
          center: { lat: view.lat, lng: view.lng },
          zoom: current.zoom,
          // Dark mode needs a map id; Google's demo id works without one configured on the box.
          mapId: config.map_id ?? 'DEMO_MAP_ID',
          colorScheme: theme === 'dark' ? 'DARK' : 'LIGHT',
          disableDefaultUI: true,
          clickableIcons: false,
          gestureHandling: interactive ? 'greedy' : 'none',
          keyboardShortcuts: interactive,
          maxZoom: MAX_ZOOM,
        })
        map.addListener('idle', () => {
          const center = map.getCenter()
          const zoom = map.getZoom()
          // A box with no room reports a meaningless camera: keep the one we were given until it has a size.
          if (center && zoom !== undefined && hasRoom()) current = { lat: center.lat(), lng: center.lng(), zoom }
          settled?.()
        })
        ready = map
        map.moveCamera({ center: { lat: current.lat, lng: current.lng }, zoom: current.zoom })
        // Built in a split view or sheet that was not laid out yet, a map stays blank: tell it when its box changes size.
        observer = new ResizeObserver(() => {
          if (!hasRoom()) return
          namespace?.maps.event.trigger(map, 'resize')
          map.moveCamera({ center: { lat: current.lat, lng: current.lng }, zoom: current.zoom })
        })
        observer.observe(element)
      })
      return {
        getView: () => current,
        setView: (next) => {
          current = next
          ready?.moveCamera({ center: { lat: next.lat, lng: next.lng }, zoom: next.zoom })
        },
        onSettled: (listener) => {
          settled = listener
        },
        destroy: () => {
          destroyed = true
          observer?.disconnect()
          settled = null
          ready = null
          element.replaceChildren()
        },
      }
    },
  }
}
