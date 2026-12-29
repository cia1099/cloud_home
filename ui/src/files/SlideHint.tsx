import { useEffect, useState } from 'react'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import { useCoarse } from './useCoarse'

const SEEN_KEY = 'ch.hint.slide'
const SHOWN_MS = 4000

/**
 * On a touch device, the first time selecting begins, a one-line hint says that sliding across more items selects them (R-105):
 * a shortcut nobody would find alone. Shown once per device for 4 s, with a dismiss button.
 */
export function SlideHint({ selecting, items = false, covered = false }: { selecting: boolean; items?: boolean; /** A menu is open: the hint makes way for good. */ covered?: boolean }) {
  const { t } = useI18n()
  const coarse = useCoarse()
  const [shown, setShown] = useState(false)
  const dismiss = () => {
    localStorage.setItem(SEEN_KEY, '1')
    setShown(false)
  }
  useEffect(() => {
    if (!selecting || !coarse || localStorage.getItem(SEEN_KEY)) return
    setShown(true)
    const timer = window.setTimeout(() => dismiss(), SHOWN_MS)
    return () => {
      window.clearTimeout(timer)
      setShown(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `dismiss` only writes storage and state
  }, [selecting, coarse])
  useEffect(() => {
    if (covered && shown) dismiss()
  }, [covered, shown]) // eslint-disable-line react-hooks/exhaustive-deps -- as above
  if (!shown) return null
  return (
    <div className="sel-hint" role="status">
      <span>{t(items ? 'sel.hint_slide_items' : 'sel.hint_slide')}</span>
      <button type="button" className="ibtn" aria-label={t('files.dismiss')} onClick={dismiss}>
        <Icon name="x" size={16} />
      </button>
    </div>
  )
}
