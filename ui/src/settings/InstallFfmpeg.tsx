import { useEffect, useId, useState, type FormEvent } from 'react'
import { ApiError } from '../api/client'
import { errorKey } from '../api/errors'
import { installFfmpeg, type Capabilities } from '../api/media'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import { useAdmin } from '../update/useAdmin'
import { INSTALL_POLL_MS, PHASE_LABEL, installing, shouldOffer } from './media'

/**
 * "Install the full ffmpeg" (R-076 d). Everyone sees the progress; the button is for whoever the box
 * lets into Administration, and it asks for the administrator password when this tab has not entered it yet.
 */
export function InstallFfmpeg({ capabilities, reload }: { capabilities: Capabilities; reload: () => void }) {
  const { t, bytes } = useI18n()
  const { access, unlock } = useAdmin()
  const field = useId()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { install } = capabilities
  const working = installing(install)

  useEffect(() => {
    if (!working) return
    const timer = window.setInterval(reload, INSTALL_POLL_MS)
    return () => window.clearInterval(timer)
  }, [working, reload])

  const offer = shouldOffer(capabilities)
  if (!working && !offer) return null

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const secret = access.state === 'unlocked' ? access.password : password
      if (access.state !== 'unlocked') await unlock(secret)
      await installFfmpeg(secret)
      setPassword('')
    } catch (cause) {
      setError(cause instanceof ApiError && cause.status === 401 ? t('admin.password_wrong') : t(errorKey(cause)))
    } finally {
      setBusy(false)
      reload()
    }
  }

  const mayInstall = access.state === 'locked' || access.state === 'unlocked'
  const button = (
    <button type="submit" className="btn primary" disabled={busy || (access.state === 'locked' && password === '')}>
      {busy && <Icon name="spinner" size={16} className="spin" />}
      {install.phase === 'failed' ? t('md.install.retry') : t('md.install.button')}
    </button>
  )
  return (
    <div>
      <h3 className="group-label">{t('md.install.title')}</h3>
      <form className="cell-list" onSubmit={(event) => void submit(event)}>
        <div className="cell ffmpeg-about">
          <div className="grow-text">
            <p className="cap">{t('md.install.text')}</p>
            {working && (
              <p className="cap" role="status">
                <Icon name="spinner" size={14} className="spin" /> {t(PHASE_LABEL[install.phase])}
              </p>
            )}
            {install.publisher && <p className="cap">{t('md.install.publisher', { p: install.publisher })}</p>}
            {install.license && <p className="cap">{t('md.license', { l: install.license })}</p>}
            {install.phase === 'failed' && (
              <p className="hint err" role="alert">
                <Icon name="alert" size={14} />
                <span>
                  {t('md.install.failed')}
                  {install.last_error && ` ${t('md.install.reason', { r: install.last_error })}`}
                </span>
              </p>
            )}
            {error && (
              <p className="cap err" role="alert">
                {error}
              </p>
            )}
          </div>
          {install.version && <span className="chip num">{t('md.version', { v: install.version })}</span>}
          {install.size_bytes !== null && <span className="chip num">{t('md.install.size', { s: bytes(install.size_bytes) })}</span>}
        </div>
        {offer && !mayInstall && (
          <div className="cell">
            <p className="cap">{t('md.install.ask_owner')}</p>
          </div>
        )}
        {offer && mayInstall && (
          <div className="cell">
            {access.state === 'locked' ? (
              <div className="field grow-text">
                <label htmlFor={field}>{t('admin.password')}</label>
                <div className="name-row">
                  <input id={field} className="input" type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} required />
                  {button}
                </div>
              </div>
            ) : (
              <>
                <span />
                {button}
              </>
            )}
          </div>
        )}
      </form>
    </div>
  )
}
