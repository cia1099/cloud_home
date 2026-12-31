import { getCapabilities } from '../api/media'
import { useLoad } from '../collections/useLoad'
import { LoadError } from '../components/StateView'
import { useI18n } from '../i18n/useI18n'
import { InstallFfmpeg } from './InstallFfmpeg'
import { ACCESS_LABEL, SOURCE_LABEL, accessOf, featureLabel, formatLabel } from './media'

/** What the box can do with video and audio: which ffmpeg it found, which features work, which formats it understands. Status only. */
export function MediaSection() {
  const { t } = useI18n()
  const { state, reload } = useLoad(getCapabilities)

  if (state.status === 'loading') return <p className="hint" role="status">{t('loading')}</p>
  if (state.status === 'error') return <LoadError error={state.error} onRetry={reload} />
  const { ffmpeg, features, formats, transcode_enabled: convertOn } = state.data

  return (
    <div className="groups">
      <div className="cell-list">
        <div className="cell">
          <div className="grow-text">
            <div className="lbl">{t(SOURCE_LABEL[ffmpeg.source])}</div>
            {ffmpeg.source === 'none' && <p className="cap">{t('md.none_hint')}</p>}
            {ffmpeg.license && <p className="cap">{t('md.license', { l: ffmpeg.license })}</p>}
          </div>
          {ffmpeg.version && <span className="chip num">{t('md.version', { v: ffmpeg.version })}</span>}
        </div>
      </div>
      <div>
        <h3 className="group-label">{t('md.features')}</h3>
        <div className="cell-list">
          {features.map((feature) => {
            const label = featureLabel(feature.id)
            return (
              <div key={feature.id} className="cell one-row">
                <span className="lbl grow-text">{label ? t(label) : feature.id}</span>
                <span className={feature.available ? 'chip ok' : 'chip'}>{t(feature.available ? 'md.on' : 'md.off')}</span>
              </div>
            )
          })}
        </div>
        {!convertOn && <p className="hint group-note">{t('md.transcode_off')}</p>}
      </div>
      <InstallFfmpeg capabilities={state.data} reload={reload} />
      <div>
        <h3 className="group-label">{t('md.formats')}</h3>
        <div className="cell-list">
          {formats.map((format) => {
            const label = formatLabel(format.id)
            return (
              <div key={format.id} className="cell one-row">
                <span className="lbl grow-text">{label ? t(label) : format.name}</span>
                <span className={format.can_read || format.can_write ? 'chip ok' : 'chip'}>{t(ACCESS_LABEL[accessOf(format)])}</span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
