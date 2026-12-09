import type { ProviderConfig } from '../api/maps'
import { loadScript } from './loadScript'
import { roadPosition, type MapProvider } from './provider'

// The few members of AMap JS API 2.0 used here.
interface AMapMap {
  getZoom: () => number
  getCenter: () => { lng: number; lat: number }
  setZoomAndCenter: (zoom: number, center: [number, number], immediately?: boolean) => void
  on: (event: 'moveend' | 'zoomend', listener: () => void) => void
  destroy: () => void
}

interface AMapNamespace {
  Map: new (element: HTMLElement, options: Record<string, unknown>) => AMapMap
}

const MAX_ZOOM = 18

/** Sets up the security configuration first (the server adds the secret code to proxied calls), then loads the SDK. */
export function amapProvider(config: ProviderConfig): MapProvider {
  return {
    id: 'amap',
    maxZoom: MAX_ZOOM,
    position: roadPosition,
    load: () => {
      const target = window as unknown as { _AMapSecurityConfig?: { serviceHost: string } }
      target._AMapSecurityConfig = { serviceHost: location.origin + (config.service_path ?? '') }
      return loadScript(`https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(config.api_key)}`)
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
