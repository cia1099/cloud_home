import { useEffect, useRef, useState } from 'react'
import { thumbnailUrl } from '../api/files'
import type { Gps } from '../api/photos'
import { useI18n } from '../i18n/useI18n'
import './maps.css'
import type { MapProvider } from './provider'

const ZOOM = 14

/** The small, non-interactive map of the lightbox's Place block: one button that opens the Map view. The lightbox is dark, so the map is too. */
export function MiniMap({ provider, id, gps, onOpen }: { provider: MapProvider; id: string; gps: Gps; onOpen: () => void }) {
  const { t, locale } = useI18n()
  const host = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    let handle: ReturnType<MapProvider['create']> | null = null
    provider.load().then(
      () => {
        if (alive && host.current) handle = provider.create(host.current, { theme: 'dark', lang: locale, view: { ...provider.position(gps), zoom: ZOOM }, interactive: false })
      },
      () => alive && setFailed(true),
    )
    const stop = provider.onKeyRejected(() => setFailed(true))
    return () => {
      alive = false
      stop()
      handle?.destroy()
    }
  }, [provider, id, gps, locale])

  return (
    <button type="button" className="mp-mini map-dark" aria-label={t('lb.map_aria')} title={t('lb.open_map')} onClick={onOpen}>
      <div ref={host} className="mp-host" />
      {failed && <div className="mp-skel still" />}
      <span className="mp-pin" aria-hidden="true">
        <span className="mp-th" style={{ backgroundImage: `url(${thumbnailUrl(id, 256)})` }} />
      </span>
    </button>
  )
}
