import { Link } from 'react-router'
import { useI18n } from '../i18n/useI18n'
import { Icon } from './Icon'

/**
 * The way back from a page behind a row, to Settings unless told otherwise; Settings then stands where it was left.
 * `phoneOnly`: the screens a phone reaches through Settings, which larger screens list in the sidebar.
 */
export function BackLink({ to = '/settings', label, phoneOnly = false }: { to?: string; label?: string; phoneOnly?: boolean }) {
  const { t } = useI18n()
  return (
    <Link className={phoneOnly ? 'chat-back settings-back' : 'chat-back'} to={to} state={{ back: true }}>
      <Icon name="chevL" size={16} />
      {label ?? t('settings.title')}
    </Link>
  )
}
