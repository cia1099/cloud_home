import { Icon } from '../components/Icon'
import { BackLink } from '../components/BackLink'
import { useI18n } from '../i18n/useI18n'
import { AdminContent } from '../update/AdminContent'
import { PasswordForm } from '../update/PasswordGate'
import { RefusedState } from '../update/RefusedState'
import { useAdmin } from '../update/useAdmin'
import { useToast } from '../toast/useToast'
import '../update/update.css'
import { usePageTitle } from '../shell/usePageTitle'

/** Administration (R-112): storage and members. Opens with the shared administrator password, or says why the box refuses this caller. */
export function AdminPage() {
  const { t } = useI18n()
  usePageTitle(t('admin.title'))
  const toast = useToast()
  const { access, unlock, lock, recheck } = useAdmin()

  return (
    <div className="page wide">
      <BackLink phoneOnly />
      <div className="au-top">
        <h1 className="h1">{t('admin.title')}</h1>
        {access.state === 'unlocked' && (
          <button
            type="button"
            className="btn plain"
            onClick={() => {
              lock()
              toast({ text: t('ad.locked_toast') })
            }}
          >
            <Icon name="lock" size={16} />
            {t('ad.lock')}
          </button>
        )}
      </div>
      {access.state === 'checking' && (
        <div className="centered" role="status" aria-label={t('loading')}>
          <Icon name="spinner" size={32} className="spin" />
        </div>
      )}
      {(access.state === 'disabled' || access.state === 'remote') && <RefusedState access={access} onRetry={recheck} />}
      {access.state === 'locked' && (
        <div className="au-state">
          <span className="au-tile" aria-hidden="true">
            <Icon name="shield" size={30} />
          </span>
          <h2>{t('pw.title')}</h2>
          <PasswordForm text="pw.x_admin" onSubmit={unlock} />
        </div>
      )}
      {access.state === 'unlocked' && <AdminContent password={access.password} />}
    </div>
  )
}
