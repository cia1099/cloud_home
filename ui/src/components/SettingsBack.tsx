import { Link } from 'react-router'
import { useI18n } from '../i18n/useI18n'
import { Icon } from './Icon'

/** Phone only: the way back to Settings from the screens that are reached through it (no sidebar there). */
export function SettingsBack() {
  const { t } = useI18n()
  return (
    <Link className="chat-back settings-back" to="/settings">
      <Icon name="chevL" size={16} />
      {t('settings.title')}
    </Link>
  )
}
