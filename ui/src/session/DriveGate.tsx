import type { ReactNode } from 'react'
import { LanguageSwitch } from '../components/LanguageSwitch'
import { StateView } from '../components/StateView'
import { useI18n } from '../i18n/useI18n'
import { isDriveMissing, useSession } from './useSession'

/** Every address of a box without its drive, signed in or not: the drive-missing state alone, until the drive is there. */
export function DriveGate({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const { session, retry } = useSession()
  if (!isDriveMissing(session)) return children
  return (
    <div className="auth">
      <LanguageSwitch className="langseg" />
      <main aria-live="polite">
        <StateView icon="drive" tone="warn" heading title={t('files.error_drive.title')} text={t('files.error_drive.text')}>
          <button type="button" className="btn primary" onClick={retry}>
            {t('retry')}
          </button>
        </StateView>
      </main>
    </div>
  )
}
