import { useId, useState, useSyncExternalStore } from 'react'
import { useNavigate } from 'react-router'
import { getPhotosSettings, setOrganizeByMonth, type PhotosSettings as Settings } from '../api/collections'
import { useLoad } from '../collections/useLoad'
import { LoadError } from '../components/StateView'
import { Switch } from '../components/Switch'
import { useI18n } from '../i18n/useI18n'
import { PHOTOS_FOLDER } from '../photos/upload'
import { usePhotoUpload } from '../photos/usePhotoUpload'
import { useOnline } from '../shell/useOnline'
import { useToast } from '../toast/useToast'
import { useUploadPickers } from '../upload/useUploadPickers'

/** The file name used in the example under the switch. */
const EXAMPLE = 'IMG_2041.jpg'

/** A computer can unzip a Google export; a phone or tablet with touch only cannot. */
const hasPointer = () => window.matchMedia('(any-pointer: fine)').matches
const noSubscription = () => () => undefined

/** The keyboard's way to the Google Photos import: its folder is dropped onto Photos by everyone else. */
function ImportCell({ disabled }: { disabled: boolean }) {
  const { t } = useI18n()
  const { takeFolder } = usePhotoUpload()
  const { inputs, pickFolder } = useUploadPickers(takeFolder)
  if (!useSyncExternalStore(noSubscription, hasPointer)) return null
  return (
    <div className="cell">
      <div className="grow-text">
        <div className="lbl">{t('gp.title')}</div>
        <p className="cap">{t('gp.set.hint')}</p>
      </div>
      <div className="method-actions">
        <button type="button" className="btn plain" disabled={disabled} onClick={pickFolder}>
          {t('gp.set.choose')}
        </button>
      </div>
      {inputs}
    </div>
  )
}

/** Where uploads from Photos go, and whether they are sorted into year and month folders (design/collections-spec.md section 10). */
export function PhotosSettings() {
  const { t } = useI18n()
  const online = useOnline()
  const navigate = useNavigate()
  const { state, reload } = useLoad(getPhotosSettings)
  const [latest, setLatest] = useState<Settings | null>(null)
  const [override, setOverride] = useState<boolean | null>(null)
  const toast = useToast()
  const switchId = useId()
  const hintId = useId()

  if (state.status === 'loading') return <p className="hint" role="status">{t('loading')}</p>
  if (state.status === 'error') return <LoadError error={state.error} onRetry={reload} />
  const settings: Settings = latest ?? state.data
  const checked = override ?? settings.organize_by_month

  const change = (next: boolean) => {
    setOverride(next)
    setOrganizeByMonth(next).then(
      (result) => {
        setLatest(result)
        setOverride(null)
        toast({ text: t('st.saved') })
      },
      () => {
        setOverride(null)
        toast({ text: t('st.fail') })
      },
    )
  }

  const now = new Date()
  const path = checked ? `${PHOTOS_FOLDER}/${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${EXAMPLE}` : `${PHOTOS_FOLDER}/${EXAMPLE}`
  return (
    <div className="cell-list">
      <div className="cell">
        <div className="grow-text">
          <div className="lbl">{t('st.upload_folder')}</div>
          <p className="cap">{t('st.upload_folder_hint')}</p>
        </div>
        <div className="method-actions folder-val">
          <span className="lbl">{t('st.upload_folder_val')}</span>
          <button type="button" className="btn plain" disabled={!settings.folder_id} onClick={() => settings.folder_id && void navigate(`/files/${encodeURIComponent(settings.folder_id)}`)}>
            {t('st.show_in_drive')}
          </button>
        </div>
      </div>
      <div className="cell one-row">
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
      <ImportCell disabled={!online} />
    </div>
  )
}
