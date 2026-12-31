import { useRef, useState } from 'react'
import { ApiError } from '../api/client'
import { errorKey } from '../api/errors'
import { fetchMe, type User } from '../api/auth'
import { getChat } from '../api/chat'
import { fetchProviders } from '../api/firebase'
import { sendVerifyCode } from '../api/profile'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import type { MessageKey } from '../i18n/messages/en'
import { useSession } from '../session/useSession'
import { useToast } from '../toast/useToast'
import { formatPhone } from './countries'
import { FirstPasswordDialog, type Proofs } from './FirstPasswordDialog'
import { IdentifierDialog, type IdentifierAction } from './IdentifierDialog'
import { PasswordDialog } from './PasswordDialog'
import { canRemove, canUnlinkThirdParty, identityOf, thirdPartyIdentities, type Provider } from './model'
import { UnlinkDialog } from './UnlinkDialog'
import { VerifyDialog } from './VerifyDialog'

const PROVIDERS: readonly Provider[] = ['email', 'phone']

type Open =
  | { kind: 'identifier'; provider: Provider; action: IdentifierAction }
  | { kind: 'verify'; provider: Provider; identifier: string; sentAt: number }
  | { kind: 'unlink'; provider: string }
  | { kind: 'password' }
  | { kind: 'first-password'; proofs: Proofs }

const providerName = (provider: string) => provider.charAt(0).toUpperCase() + provider.slice(1)

/** Email and phone: verified state, and add / change / remove / verify through the one-time-code dialogs; then Google and Apple, which can be unlinked (R-103); the password is the last row. */
export function SignInMethods({ user }: { user: User }) {
  const { t } = useI18n()
  const { setUser } = useSession()
  const toast = useToast()
  const [open, setOpen] = useState<Open | null>(null)
  const [sending, setSending] = useState<Provider | null>(null)
  const [asking, setAsking] = useState(false)
  const passwordButton = useRef<HTMLButtonElement>(null)

  // The dialog opens once both answers are there, so that nothing appears in it later.
  const startFirstPassword = async () => {
    if (asking) return
    setAsking(true)
    try {
      const hasGoogle = user.identities.some((i) => i.provider === 'google')
      const [providers, chat] = await Promise.all([hasGoogle ? fetchProviders() : 'off', getChat()])
      setOpen({ kind: 'first-password', proofs: { google: providers !== 'off', chat: chat.apps.some((a) => a.enabled && a.linked && !a.unreachable) } })
    } catch (cause) {
      toast({ text: t(errorKey(cause)) })
    } finally {
      setAsking(false)
    }
  }

  /** The dialog is gone; the row has the focus, whose button now says Change. */
  const passwordIsSet = (updated: User, text: MessageKey) => {
    done(updated, text)
    window.setTimeout(() => passwordButton.current?.focus())
  }

  const startVerify = async (provider: Provider, identifier: string) => {
    setSending(provider)
    try {
      await sendVerifyCode(provider)
      setOpen({ kind: 'verify', provider, identifier, sentAt: Date.now() })
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        // Verified elsewhere in the meantime: just show the current state.
        await fetchMe().then(setUser, () => undefined)
      } else {
        toast({ text: t(cause instanceof ApiError && cause.code === 'BAD_REQUEST' ? 'account.code.limit' : errorKey(cause)) })
      }
    } finally {
      setSending(null)
    }
  }

  const done = (updated: User, text: MessageKey) => {
    setUser(updated)
    setOpen(null)
    toast({ text: t(text) })
  }

  const unverifiedAfterChange = (updated: User, provider: Provider) => identityOf(updated, provider)?.verified === false

  const thirdParty = thirdPartyIdentities(user)
  const unlinkable = canUnlinkThirdParty(user)
  const lastOne = user.identities.filter((i) => i.provider === 'email' || i.provider === 'phone').length === 1

  return (
    <>
      <div className="cell-list">
        {PROVIDERS.map((provider) => {
          const identity = identityOf(user, provider)
          const label = t(provider === 'email' ? 'auth.email' : 'auth.phone')
          const value = identity ? (provider === 'phone' ? formatPhone(identity.identifier) : identity.identifier) : null
          const managed = identity?.managed_by ?? null
          return (
            <div className="cell method" key={provider}>
              <Icon name={provider === 'email' ? 'mail' : 'phone'} size={20} />
              <div className="method-text">
                <span className="lbl">{label}</span>
                <span className="dim method-value" dir="auto">
                  {value ?? t('account.not_set')}
                </span>
                {managed && <span className="hint">{t('account.managed_by', { provider: providerName(managed) })}</span>}
              </div>
              {identity &&
                (identity.verified ? (
                  <span className="chip ok">
                    <Icon name="check" size={14} />
                    {t('account.verified')}
                  </span>
                ) : (
                  <span className="chip warn">
                    <Icon name="alert" size={14} />
                    {t('account.not_verified')}
                  </span>
                ))}
              {!managed && (
                <div className="method-actions">
                  {!identity && (
                    <button type="button" className="btn plain" onClick={() => setOpen({ kind: 'identifier', provider, action: 'add' })}>
                      {t('account.add')}
                    </button>
                  )}
                  {identity && !identity.verified && (
                    <button type="button" className="btn primary" disabled={sending === provider} onClick={() => void startVerify(provider, identity.identifier)}>
                      {t('account.verify')}
                    </button>
                  )}
                  {identity && (
                    <button type="button" className="btn plain" onClick={() => setOpen({ kind: 'identifier', provider, action: 'change' })}>
                      {t('account.change')}
                    </button>
                  )}
                  {identity && canRemove(user, provider) && (
                    <button type="button" className="btn plain danger-text" onClick={() => setOpen({ kind: 'identifier', provider, action: 'remove' })}>
                      {t('account.remove')}
                    </button>
                  )}
                </div>
              )}
            </div>
          )
        })}
        {thirdParty.map(({ provider }) => (
            <div className="cell method" key={provider}>
              <Icon name="link" size={20} />
              <div className="method-text">
                <span className="lbl">{providerName(provider)}</span>
                <span className="dim method-value">{t('methods.linked')}</span>
                {!unlinkable && (
                  <span id={`unlink-${provider}-why`} className="hint">
                    {t('methods.last_only')}
                  </span>
                )}
              </div>
              <div className="method-actions">
                <button
                  type="button"
                  className="btn plain danger-text"
                  disabled={!unlinkable}
                  aria-describedby={unlinkable ? undefined : `unlink-${provider}-why`}
                  onClick={() => setOpen({ kind: 'unlink', provider })}
                >
                  {t('methods.unlink')}
                </button>
              </div>
            </div>
          ))}
        <div className="cell method">
          <Icon name="lock" size={20} />
          <div className="method-text">
            <span className="lbl">{t('auth.password')}</span>
            {!user.has_password && <span className="hint">{t('account.password.none')}</span>}
          </div>
          <div className="method-actions">
            {/* One button for both, so that it keeps the focus when it turns into Change. */}
            <button
              ref={passwordButton}
              type="button"
              className="btn plain"
              aria-label={user.has_password ? undefined : t('pwset.title')}
              aria-busy={asking}
              onClick={() => (user.has_password ? setOpen({ kind: 'password' }) : void startFirstPassword())}
            >
              {asking && <Icon name="spinner" size={16} className="spin" />}
              {t(user.has_password ? 'account.change' : 'pwset.set')}
            </button>
          </div>
        </div>
      </div>
      {lastOne && <p className="hint group-note">{t('account.keep_one')}</p>}

      {open?.kind === 'identifier' && (
        <IdentifierDialog
          user={user}
          provider={open.provider}
          action={open.action}
          onClose={() => setOpen(null)}
          onDone={(updated) => done(updated, open.action !== 'remove' && unverifiedAfterChange(updated, open.provider) ? 'account.saved_verify' : 'account.saved')}
        />
      )}
      {open?.kind === 'password' && (
        <PasswordDialog
          onClose={() => setOpen(null)}
          onDone={() => {
            setOpen(null)
            toast({ text: t('account.password.changed') })
          }}
        />
      )}
      {open?.kind === 'first-password' && (
        <FirstPasswordDialog
          user={user}
          proofs={open.proofs}
          onClose={() => setOpen(null)}
          onDone={(updated) => passwordIsSet(updated, 'pwset.done')}
          // Set in the meantime (another tab or device): show the account as it is now.
          onTaken={() =>
            void fetchMe().then(
              (updated) => passwordIsSet(updated, 'error.PASSWORD_ALREADY_SET'),
              (cause: unknown) => {
                setOpen(null)
                toast({ text: t(errorKey(cause)) })
              },
            )
          }
        />
      )}
      {open?.kind === 'unlink' && (
        <UnlinkDialog
          user={user}
          provider={open.provider}
          onDone={(updated) => done(updated, 'methods.unlinked_toast')}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === 'verify' && (
        <VerifyDialog
          provider={open.provider}
          identifier={open.identifier}
          sentAt={open.sentAt}
          onClose={() => setOpen(null)}
          onDone={(updated) => done(updated, 'account.verify.done')}
        />
      )}
    </>
  )
}
