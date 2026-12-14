import { useState, type FormEvent } from 'react'
import type { LinkProof } from '../api/firebase'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import type { MessageKey } from '../i18n/messages/en'
import { linkConfirmFailure } from './googleSignIn'
import { PasswordField } from './PasswordField'

/**
 * "Confirm it's you": Google proved an email that belongs to a password account which has not verified it. Nothing is linked
 * until that account's password is entered once. `onConfirm` resolves when the link worked (the caller continues as after a
 * normal Google sign-in); a rejection is shown here (wrong password) or ends the dialog through `onFail`.
 */
export function LinkConfirmDialog({ proof, onConfirm, onFail, onClose }: { proof: LinkProof; onConfirm: (password: string) => Promise<void>; onFail: (key: MessageKey) => void; onClose: () => void }) {
  const { t } = useI18n()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [wrong, setWrong] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setWrong(false)
    try {
      await onConfirm(password)
    } catch (cause) {
      const failure = linkConfirmFailure(cause)
      if (failure.retry) {
        setWrong(true)
        setPassword('')
      } else {
        onFail(failure.key)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog title={t('oauth.link.title')} onClose={onClose}>
      <form className="dialog-form" onSubmit={(event) => void submit(event)}>
        <p className="hint">{t('oauth.link.body', { email: proof.email })}</p>
        <PasswordField value={password} onChange={setPassword} invalid={wrong} autoComplete="current-password" />
        <div role="alert">
          {wrong && (
            <p className="hint err">
              <Icon name="alert" size={16} />
              {t('oauth.link.wrong_password')}
            </p>
          )}
        </div>
        <div className="row-end">
          <button type="button" className="btn plain" onClick={onClose}>
            {t('files.cancel')}
          </button>
          <button type="submit" className="btn primary" disabled={busy || password === ''}>
            {t('oauth.link.link')}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
