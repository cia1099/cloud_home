import { Icon } from '../components/Icon'
import { StateView } from '../components/StateView'
import { useI18n } from '../i18n/useI18n'
import { useToast } from '../toast/useToast'
import { HomeAddressCard } from './HomeAddressCard'
import type { AdminAccess } from './useAdmin'

/** The report site's Setup guide (R-118): explains the administrator password and the home-network rule. */
const SETUP_GUIDE_URL = 'https://report.cia1099.cloudns.ch/setup/install/'

const ENV_LINE = 'ADMIN_PASSWORD=…'

/** Why the box does not open Administration to this caller, and the next step (by error code, never a generic error). */
export function RefusedState({ access, onRetry }: { access: Extract<AdminAccess, { state: 'disabled' | 'remote' }>; onRetry: () => void }) {
  const { t } = useI18n()
  const toast = useToast()
  const remote = access.state === 'remote'

  const copy = () => {
    navigator.clipboard.writeText('ADMIN_PASSWORD=').then(
      () => toast({ text: t('ad.copied') }),
      () => toast({ text: t('error.UNKNOWN') }),
    )
  }

  return (
    <StateView icon={remote ? 'shield' : 'lock'} tone={remote ? 'warn' : 'gray'} title={t(remote ? 'ad.remote_t' : 'ad.off_t')} text={t(remote ? 'ad.remote_x' : 'ad.off_x')}>
      {remote && access.clientIp && <p className="au-fine num">{t('ad.remote_ip', { ip: access.clientIp })}</p>}
      {!remote && (
        <div className="au-code">
          <span>{ENV_LINE}</span>
          <button type="button" className="btn text" onClick={copy}>
            {t('ad.copy')}
          </button>
        </div>
      )}
      <HomeAddressCard />
      <div className="au-tg">
        <a className="btn primary" href={SETUP_GUIDE_URL} target="_blank" rel="noopener noreferrer" aria-label={`${t('ad.help')} (${t('ho.ext')})`}>
          <Icon name="external" size={16} />
          {t('ad.help')}
        </a>
        {remote && (
          <button type="button" className="btn plain" onClick={onRetry}>
            {t('retry')}
          </button>
        )}
      </div>
    </StateView>
  )
}
