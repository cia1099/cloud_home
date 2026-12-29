import { useId, useState } from 'react'
import '../maps/maps.css'
import { Icon } from '../components/Icon'
import { Switch } from '../components/Switch'
import { useI18n } from '../i18n/useI18n'
import { PROVIDER_LABEL } from '../maps/choice'
import { useMaps } from '../maps/useMaps'

/** The map switch, the provider choice and the privacy sentence, or why there is no map (design/photos-map-spec.md section 8). */
export function MapSettings() {
  const { t } = useI18n()
  const maps = useMaps()
  const switchId = useId()
  const noteId = useId()
  const [failed, setFailed] = useState(false)
  if (!maps.ready) return null
  if (!maps.provider) {
    return (
      <div className="cell-list mp-set">
        <div className="cell mp-none">
          <span className="mp-tile" aria-hidden="true">
            <Icon name="map" size={26} />
          </span>
          <div className="lbl">{t('mapset.none_title')}</div>
          <p className="cap">{t('mapset.none_text')}</p>
        </div>
      </div>
    )
  }
  const name = t(PROVIDER_LABEL[maps.provider.id])
  return (
    <div className="mp-set">
      <div className="cell-list">
        <div className="cell one-row">
          <div id={switchId} className="lbl grow-text">
            {t('mapset.toggle')}
          </div>
          <Switch checked={maps.enabled} labelledBy={switchId} describedBy={noteId} onChange={maps.setEnabled} />
        </div>
        <div className="cell">
          <span className="lbl grow-text">{maps.providers.length > 1 ? t('mapset.provider') : t('mapset.provider_fixed', { provider: name })}</span>
          {maps.providers.length > 1 && (
            <div className="seg" role="radiogroup" aria-label={t('mapset.provider')}>
              {maps.providers.map((id) => (
                <button key={id} type="button" role="radio" aria-checked={maps.provider?.id === id} onClick={() => void maps.choose(id).then((ok) => setFailed(!ok))}>
                  {t(PROVIDER_LABEL[id])}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {failed && <p className="hint err group-note">{t('st.fail')}</p>}
      <p id={noteId} className="cap group-note">
        {t('map.privacy', { provider: name })} {t('mapset.group_note')}
      </p>
    </div>
  )
}
