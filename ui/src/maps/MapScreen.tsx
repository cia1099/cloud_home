import { fetchMapPoints, fetchPlaces } from '../api/photos'
import { useLoad } from '../collections/useLoad'
import { LoadError } from '../components/StateView'
import { useI18n } from '../i18n/useI18n'
import type { MapApi } from '../photos/Wall'
import { PROVIDER_LABEL } from './choice'
import { MapCard } from './MapCard'
import { MapSplit } from './MapSplit'
import './maps.css'
import { useMaps } from './useMaps'


/** The Map view of Photos: first-time card, loading and error states, empty library, and the split view of the map and its photos (design/photos-map-spec.md sections 3 to 6 and 13). */
export function MapScreen({ api, focusId, onLeave, onBrowsePlace }: { api: MapApi; focusId: string | null; onLeave: () => void; onBrowsePlace: () => void }) {
  const { t } = useI18n()
  const maps = useMaps()
  const { state, reload } = useLoad((signal) => fetchMapPoints({}, signal), true)
  const places = useLoad((signal) => fetchPlaces({}, signal), true)
  const noLocation = places.state.status === 'ready' ? (places.state.data.no_location?.count ?? 0) : 0

  if (!maps.provider) return null
  if (!maps.enabled) {
    return (
      <div className="mp-view">
        <div className="mp-wrap">
          <div className="mp-skel still" />
          <MapCard icon="map" title={t('map.intro_title')}>
            <p className="mp-pv">{t('map.privacy', { provider: t(PROVIDER_LABEL[maps.provider.id]) })}</p>
            <p className="mp-alt">{t('map.intro_alt')}</p>
            <div className="mp-btns">
              <button type="button" className="btn" onClick={onLeave}>
                {t('map.not_now')}
              </button>
              <button type="button" className="btn pri" onClick={() => maps.setEnabled(true)}>
                {t('map.turn_on')}
              </button>
            </div>
          </MapCard>
        </div>
      </div>
    )
  }
  if (state.status === 'loading') return <div className="mp-view"><div className="mp-wrap"><div className="mp-skel" role="status" aria-label={t('map.loading')} /></div></div>
  if (state.status === 'error') return <LoadError error={state.error} onRetry={reload} />
  if (state.data.length === 0) {
    return (
      <div className="mp-view">
        <div className="mp-wrap">
          <div className="mp-skel still" />
          <MapCard icon="pin" title={t('map.empty_title')}>
            <p>{t('map.empty_text')}</p>
          </MapCard>
        </div>
      </div>
    )
  }
  return <MapSplit provider={maps.provider} points={state.data} api={api} focusId={focusId} noLocation={noLocation} onBrowsePlace={onBrowsePlace} onChanged={reload} />
}
