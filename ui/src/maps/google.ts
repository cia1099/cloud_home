import type { ProviderConfig } from '../api/maps'
import type { Locale } from '../i18n/locale'
import { loadScript } from './loadScript'
import { roadPosition, type MapProvider } from './provider'

// The few members of the Google Maps JavaScript API used here (the SDK ships no npm types we depend on).
interface GoogleMap {
  getCenter: () => { lat: () => number; lng: () => number } | undefined
  getZoom: () => number | undefined
  moveCamera: (camera: { center: { lat: number; lng: number }; zoom: number }) => void
  addListener: (event: 'idle', listener: () => void) => void
}

interface GoogleNamespace {
  maps: { importLibrary: (name: 'maps') => Promise<{ Map: new (element: HTMLElement, options: Record<string, unknown>) => GoogleMap }> }
}

const LANGUAGE: Record<Locale, string> = { en: 'en', 'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW' }
const MAX_ZOOM = 19

let sdk: Promise<GoogleNamespace> | null = null

/** The SDK's language is fixed by its first load; a later change of the interface language shows after a reload. */
function loadSdk(key: string, lang: Locale): Promise<GoogleNamespace> {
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
    load: async () => {
      namespace = await loadSdk(config.api_key, lang)
    },
    create: (element, { theme, view, interactive }) => {
      let ready: GoogleMap | null = null
      let current = view
      let settled: (() => void) | null = null
      void namespace?.maps.importLibrary('maps').then(({ Map }) => {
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
          if (center && zoom !== undefined) current = { lat: center.lat(), lng: center.lng(), zoom }
          settled?.()
        })
        ready = map
        map.moveCamera({ center: { lat: current.lat, lng: current.lng }, zoom: current.zoom })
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
          settled = null
          ready = null
          element.replaceChildren()
        },
      }
    },
  }
}
