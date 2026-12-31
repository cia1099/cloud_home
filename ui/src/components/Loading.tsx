import { useI18n } from '../i18n/useI18n'
import { Icon } from './Icon'

/** The whole page while the app does not yet know what to show. */
export function Loading() {
  const { t } = useI18n()
  return (
    <div className="centered" role="status" aria-label={t('loading')}>
      <Icon name="spinner" size={32} className="spin" />
    </div>
  )
}
