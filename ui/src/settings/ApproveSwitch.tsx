import { useId, useState } from 'react'
import { Link } from 'react-router'
import { errorKey } from '../api/errors'
import { setApproveNewDevices } from '../api/devices'
import { Switch } from '../components/Switch'
import { useI18n } from '../i18n/useI18n'
import { useSession } from '../session/useSession'
import { useToast } from '../toast/useToast'
import './devices.css'

/**
 * Approve New Devices (R-094): a switch in its row. It is dimmed with its reason written next to it until at least one chat app is
 * connected, so nobody can lock themselves out; the server keeps it on while any link remains.
 */
export function ApproveSwitch({ linked, disabled, showLink = false }: { linked: boolean; disabled: boolean; showLink?: boolean }) {
  const { t } = useI18n()
  const { session, setUser } = useSession()
  const toast = useToast()
  const ids = useId()
  const [busy, setBusy] = useState(false)
  const user = session.phase === 'authed' ? session.user : null
  if (!user) return null
  const on = user.approve_new_devices

  const change = (next: boolean) => {
    setBusy(true)
    setApproveNewDevices(next)
      .then(
        (updated) => {
          setUser(updated)
          if (next) toast({ text: t('devices.approve_toast') })
        },
        (cause: unknown) => toast({ text: t(errorKey(cause)) }),
      )
      .finally(() => setBusy(false))
  }

  return (
    <div className="cell-list">
      <div className="cell dev-approve">
        <div className="dev-text">
          <div id={`${ids}-l`} className="lbl">
            {t('devices.approve')}
          </div>
          <p id={`${ids}-h`} className="hint">
            {t('devices.approve_x')}
          </p>
          <p className="hint">
            {t(linked ? 'ap.appr_on' : 'ap.appr_off')} {showLink && !linked && <Link to="/settings/chat">{t('ap.title')}</Link>}
          </p>
        </div>
        <Switch checked={on} labelledBy={`${ids}-l`} describedBy={`${ids}-h`} disabled={disabled || busy || (!linked && !on)} onChange={change} />
      </div>
    </div>
  )
}
