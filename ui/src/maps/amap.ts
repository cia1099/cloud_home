import type { ProviderConfig } from '../api/maps'
import { roadBounds } from './area'
import { loadScript } from './loadScript'
import { toRoad } from './gcj02'
import { rejectionSignal, roadPosition, type MapProvider } from './provider'

// The few members of AMap JS API 2.0 used here.
interface AMapMap {
  getZoom: () => number
  getCenter: () => { lng: number; lat: number }
  setZoomAndCenter: (zoom: number, center: [number, number], immediately?: boolean) => void
  on: (event: 'moveend' | 'zoomend', listener: () => void) => void
  destroy: () => void
}

interface AMapRegeocode {
  formattedAddress: string
  addressComponent: { neighborhood?: string; township?: string; district?: string }
}

interface AMapGeocoder {
  getAddress: (at: [number, number], done: (status: string, result: { regeocode?: AMapRegeocode } | string) => void) => void
}

interface AMapNamespace {
  Map: new (element: HTMLElement, options: Record<string, unknown>) => AMapMap
  Geocoder: new (options: Record<string, unknown>) => AMapGeocoder
  plugin: (names: string[], ready: () => void) => void
}

const MAX_ZOOM = 18

/** What AMap answers when it refuses the key, the domain or the security code (its web-service error codes). */
const KEY_ERRORS = /^(INVALID_USER_KEY|USERKEY_PLAT_NOMATCH|INVALID_USER_DOMAIN|INVALID_USER_SCODE|USER_KEY_RECYCLED)/

/** Sets up the security configuration first (the server adds the secret code to proxied calls), then loads the SDK. */
export function amapProvider(config: ProviderConfig): MapProvider {
  const rejected = rejectionSignal()
  /** The map script loads even with a refused key and the map just stays blank, so one lookup of a fixed point (no photo data) tells. */
  const checkKey = () => {
    const AMap = (window as unknown as { AMap: AMapNamespace }).AMap
    AMap.plugin(['AMap.Geocoder'], () =>
      new AMap.Geocoder({}).getAddress([116.397, 39.909], (status, result) => {
        if (status === 'error' && typeof result === 'string' && KEY_ERRORS.test(result)) rejected.raise()
      }),
    )
  }
  return {
    id: 'amap',
    maxZoom: MAX_ZOOM,
    position: roadPosition,
    bounds: roadBounds,
    onKeyRejected: rejected.listen,
    load: () => {
      const target = window as unknown as { _AMapSecurityConfig?: { serviceHost: string } }
      target._AMapSecurityConfig = { serviceHost: location.origin + (config.service_path ?? '') }
      return loadScript(`https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(config.api_key)}`).then(checkKey)
    },
    reverseGeocode: async (wgs) => {
      const AMap = (window as unknown as { AMap: AMapNamespace }).AMap
      await new Promise<void>((resolve) => AMap.plugin(['AMap.Geocoder'], resolve))
      const road = toRoad(wgs)
      const found = await new Promise<AMapRegeocode>((resolve, reject) =>
        new AMap.Geocoder({}).getAddress([road.lng, road.lat], (status, result) => (status === 'complete' && typeof result !== 'string' && result.regeocode?.formattedAddress ? resolve(result.regeocode) : reject(new Error(status)))),
      )
      const { neighborhood, township, district } = found.addressComponent
      return { title: neighborhood || township || district || null, address: found.formattedAddress }
    },
    directionsUrl: (wgs, name) => {
      const { lat, lng } = toRoad(wgs)
      return `https://uri.amap.com/navigation?to=${lng.toFixed(6)},${lat.toFixed(6)},${encodeURIComponent(name)}&coordinate=gaode&callnative=1`
    },
    create: (element, { theme, lang, view, interactive }) => {
      const AMap = (window as unknown as { AMap: AMapNamespace }).AMap
      const map = new AMap.Map(element, {
        zoom: view.zoom,
        center: [view.lng, view.lat],
        viewMode: '2D',
        mapStyle: theme === 'dark' ? 'amap://styles/dark' : 'amap://styles/normal',
        // AMap has no Traditional Chinese labels: they show in Simplified.
        lang: lang === 'en' ? 'en' : 'zh_cn',
        zooms: [2, MAX_ZOOM],
        dragEnable: interactive,
        zoomEnable: interactive,
        doubleClickZoom: interactive,
        scrollWheel: interactive,
        touchZoom: interactive,
        keyboardEnable: interactive,
      })
      return {
        getView: () => {
          const center = map.getCenter()
          return { lat: center.lat, lng: center.lng, zoom: map.getZoom() }
        },
        setView: (next) => map.setZoomAndCenter(next.zoom, [next.lng, next.lat], true),
        onSettled: (listener) => {
          map.on('moveend', listener)
          map.on('zoomend', listener)
        },
        destroy: () => map.destroy(),
      }
    },
  }
}
