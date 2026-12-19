import { useI18n } from '../i18n/useI18n'
import { useUpdateAvailable } from './useUpdateStatus'

/** The one badge of System Update: a dot while a newer version waits, never a number. */
export function UpdateDot() {
  const { t } = useI18n()
  if (!useUpdateAvailable()) return null
  return <span className="au-dot" role="img" aria-label={t('nav.update_dot')} />
}
