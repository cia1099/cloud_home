import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'

/** One row of the "Can't scan?" list: a label, a selectable value and a Copy button. */
export function CopyRow({ label, value, mono = false, onCopy }: { label: string; value: string; mono?: boolean; onCopy: (button: HTMLElement) => void }) {
  const { t } = useI18n()
  return (
    <div className="cell chat-row">
      <span className="k">{label}</span>
      <span className={mono ? 'v mono' : 'v'}>{value}</span>
      <button type="button" className="ibtn" aria-label={t('chat.copy', { what: label })} onClick={(event) => onCopy(event.currentTarget)}>
        <Icon name="copy" size={18} />
      </button>
    </div>
  )
}
