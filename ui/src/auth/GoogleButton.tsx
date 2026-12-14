import { useState } from 'react'
import { useNavigate } from 'react-router'
import type { ApprovalRequest } from '../api/auth'
import { fetchFirebaseConfig, fetchProviders, linkProofOf, type LinkProof } from '../api/firebase'
import { errorKey } from '../api/errors'
import { Icon } from '../components/Icon'
import { useRemote } from '../data/useRemote'
import { useI18n } from '../i18n/useI18n'
import type { MessageKey } from '../i18n/messages/en'
import { useSession } from '../session/useSession'
import { LinkConfirmDialog } from './LinkConfirmDialog'
import { firebaseFailure, googleIdToken, PopupClosed } from './googleSignIn'

/** "Continue with Google": hidden when the server has it off, disabled while it is temporarily unavailable. */
export function GoogleButton({ onApproval }: { onApproval: (request: ApprovalRequest) => void }) {
  const { t } = useI18n()
  const { state } = useRemote(fetchProviders)
  const { signInWithGoogle, confirmGoogleLink } = useSession()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [proof, setProof] = useState<LinkProof | null>(null)
  const [failure, setFailure] = useState<{ key: MessageKey; params?: Record<string, string> } | null>(null)

  if (state.status !== 'ready' || state.data === 'off') return null
  const unavailable = state.data === 'unavailable'

  function proceed(outcome: Awaited<ReturnType<typeof signInWithGoogle>>) {
    if (outcome.status === 'pending_approval') navigate('/pending', { replace: true })
    else if (outcome.status === 'approval_needed') onApproval(outcome.request)
  }

  async function start() {
    setBusy(true)
    setFailure(null)
    try {
      const idToken = await googleIdToken(await fetchFirebaseConfig())
      proceed(await signInWithGoogle(idToken))
    } catch (cause) {
      const needsPassword = linkProofOf(cause)
      if (needsPassword) setProof(needsPassword)
      else if (!(cause instanceof PopupClosed)) setFailure(firebaseFailure(cause, window.location.hostname) ?? { key: errorKey(cause) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="oauth">
      <p className="oauth-or" aria-hidden="true">
        {t('oauth.or')}
      </p>
      <button type="button" className="btn plain lg block" disabled={busy || unavailable} onClick={() => void start()}>
        {t('oauth.continue_google')}
      </button>
      {unavailable && <p className="hint">{t('oauth.unavailable')}</p>}
      <div role="alert">
        {failure && (
          <p className="hint err">
            <Icon name="alert" size={16} />
            {t(failure.key, failure.params)}
          </p>
        )}
      </div>
      {proof && (
        <LinkConfirmDialog
          proof={proof}
          onConfirm={async (password) => {
            proceed(await confirmGoogleLink(proof.token, password))
            setProof(null)
          }}
          onFail={(key) => {
            setProof(null)
            setFailure({ key })
          }}
          onClose={() => setProof(null)}
        />
      )}
    </div>
  )
}
