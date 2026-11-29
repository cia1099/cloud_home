import { useEffect, useId, useState } from 'react'
import { useNavigate } from 'react-router'
import { getPhotosSettings, setOrganizeByMonth, type PhotosSettings as Settings } from '../api/collections'
import { useLoad } from '../collections/useLoad'
import { Icon } from '../components/Icon'
import { LoadError } from '../components/StateView'
import { Switch } from '../components/Switch'
import { useI18n } from '../i18n/useI18n'
import { PHOTOS_FOLDER } from '../photos/upload'
import { useOnline } from '../shell/useOnline'

const SAVED_MS = 3000
/** The file name used in the example under the switch. */
const EXAMPLE = 'IMG_2041.jpg'

/** Where uploads from Photos go, and whether they are sorted into year and month folders (design/collections-spec.md section 10). */
export function PhotosSettings() {
  const { t } = useI18n()
  const online = useOnline()
  const navigate = useNavigate()
  const { state, reload } = useLoad(getPhotosSettings)
  const [latest, setLatest] = useState<Settings | null>(null)
  const [override, setOverride] = useState<boolean | null>(null)
  const [saved, setSaved] = useState(false)
  const [failed, setFailed] = useState(false)
  const switchId = useId()
  const hintId = useId()

  useEffect(() => {
    if (!saved) return
    const timer = window.setTimeout(() => setSaved(false), SAVED_MS)
    return () => window.clearTimeout(timer)
  }, [saved])

  if (state.status === 'loading') return <p className="hint" role="status">{t('loading')}</p>
  if (state.status === 'error') return <LoadError error={state.error} onRetry={reload} />
  const settings: Settings = latest ?? state.data
  const checked = override ?? settings.organize_by_month

  const change = (next: boolean) => {
    setOverride(next)
    setFailed(false)
    setSaved(false)
    setOrganizeByMonth(next).then(
      (result) => {
        setLatest(result)
        setOverride(null)
        setSaved(true)
      },
      () => {
        setOverride(null)
        setFailed(true)
      },
    )
  }

  const now = new Date()
  const path = checked ? `${PHOTOS_FOLDER}/${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${EXAMPLE}` : `${PHOTOS_FOLDER}/${EXAMPLE}`
  return (
    <div className="sp-wrap">
      <h3 className="group-label">{t('st.upload_sec')}</h3>
      <div className="cell-list">
        <div className="cell">
          <div>
            <div className="lbl">{t('st.upload_folder')}</div>
            <p className="cap">{t('st.upload_folder_hint')}</p>
          </div>
          <span className="lbl">{t('st.upload_folder_val')}</span>
          <button type="button" className="btn plain" disabled={!settings.folder_id} onClick={() => settings.folder_id && void navigate(`/files/${encodeURIComponent(settings.folder_id)}`)}>
            {t('st.show_in_drive')}
          </button>
        </div>
        <div className="cell">
          <div className="grow-text">
            <div id={switchId} className="lbl">
              {t('st.by_month')}
            </div>
            <p id={hintId} className="cap ex">
              {t('st.by_month_hint', { path })}
            </p>
          </div>
          <Switch checked={checked} labelledBy={switchId} describedBy={hintId} disabled={!online} onChange={change} />
        </div>
      </div>
      <p className="cap status-line" role="status">
        {saved && (
          <span className="chip-ok">
            <Icon name="check" size={14} />
            {t('st.saved')}
          </span>
        )}
        {failed && <span className="hint err">{t('st.fail')}</span>}
      </p>
    </div>
  )
}
