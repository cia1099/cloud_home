import { useId } from 'react'
import { DEFAULT_DOWNLOAD_LIMIT, DOWNLOAD_LIMIT_KEY, DOWNLOAD_LIMIT_STEPS, parseDownloadLimit } from '../api/download'
import { usePreference } from '../files/prefs'
import { useI18n } from '../i18n/useI18n'
import { useToast } from '../toast/useToast'

/** From what total size a selection of files is packed into one archive (R-113); kept on this device, like the view and sort. */
export function DownloadSection() {
  const { t, bytes } = useI18n()
  const toast = useToast()
  const [limit, setLimit] = usePreference(DOWNLOAD_LIMIT_KEY, DEFAULT_DOWNLOAD_LIMIT, parseDownloadLimit)
  const labelId = useId()
  const hintId = useId()
  return (
    <section>
      <h2 className="group-label">{t('st.dl.title')}</h2>
      <div className="cell-list">
        <div className="cell">
          <span className="upd-grow">
            <span id={labelId} className="lbl upd-block">
              {t('st.dl.limit')}
            </span>
            <span id={hintId} className="hint upd-block">
              {t('st.dl.hint')}
            </span>
          </span>
          <select aria-labelledby={labelId} aria-describedby={hintId} className="input upd-select short" value={limit} onChange={(e) => {
              setLimit(Number(e.target.value))
              toast({ text: t('st.saved') })
            }}>
            {DOWNLOAD_LIMIT_STEPS.map((step) => (
              <option key={step} value={step}>
                {bytes(step)}
              </option>
            ))}
          </select>
        </div>
      </div>
    </section>
  )
}
