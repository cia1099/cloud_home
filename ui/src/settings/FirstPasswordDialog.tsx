import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type RefObject } from 'react'
import type { User } from '../api/auth'
import { ApiError } from '../api/client'
import { errorKey } from '../api/errors'
import { fetchFirebaseConfig } from '../api/firebase'
import { sendFirstPasswordCode, setFirstPassword } from '../api/methods'
import { googleProofFailure, loadGoogle, PopupClosed } from '../auth/googleSignIn'
import { PasswordField } from '../auth/PasswordField'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icon'
import type { MessageKey } from '../i18n/messages/en'
import { useI18n } from '../i18n/useI18n'
import { formatPhone } from './countries'
import { isCodeComplete, isPasswordLongEnough } from './model'
import { CodeStep, ErrorLine } from './Parts'

/** The server refuses a code after this many wrong answers. */
const CODE_TRIES = 5

/** The proofs this account can give: its Google sign-in, or a code in its chat. */
export interface Proofs {
  google: boolean
  chat: boolean
}

interface Failure {
  key: MessageKey
  params?: Record<string, string>
}

/**
 * Sets the password of an account that has none (R-129, design/app-spec.md section 8). The password is typed first and
 * sent together with a fresh proof: a Google sign-in, or a code from the account's chat.
 */
export function FirstPasswordDialog({ user, proofs, onDone, onTaken, onClose }: { user: User; proofs: Proofs; onDone: (user: User) => void; onTaken: () => void; onClose: () => void }) {
  const { t } = useI18n()
  const errorId = useId()
  const [password, setPassword] = useState('')
  const [chat, setChat] = useState(proofs.chat)
  /** When the code of step 2 was sent; null is step 1. */
  const [sentAt, setSentAt] = useState<number | null>(null)
  const [code, setCode] = useState('')
  const [wrong, setWrong] = useState(0)
  const [busy, setBusy] = useState<'google' | 'send' | 'set' | null>(null)
  const [failure, setFailure] = useState<Failure | null>(null)
  const [popup, setPopup] = useState<{ open: () => Promise<string> } | 'loading' | 'failed'>('loading')
  const open = useRef(true)
  const passwordField = useRef<HTMLInputElement>(null)
  const codeField = useRef<HTMLInputElement>(null)
  /** The blue button (*Done* when there is no way to prove anything). */
  const mainButton = useRef<HTMLButtonElement>(null)
  const chatButton = useRef<HTMLButtonElement>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)
  /** Where the focus goes once nothing is locked: a button that is disabled while something runs has lost it. */
  const refocus = useRef<RefObject<HTMLElement | null> | null>(null)
  const waiting = busy !== null || (proofs.google && popup === 'loading')

  useEffect(() => {
    if (waiting || !refocus.current) return
    // The button that was used may be gone with the chat: then the blue one.
    ;(refocus.current.current ?? mainButton.current)?.focus()
    refocus.current = null
  })

  const address = user.email ?? (user.phone ? formatPhone(user.phone) : user.username)

  // Loaded when the dialog opens: the popup must open straight from the click, or the browser blocks it.
  const load = useCallback(() => {
    void fetchFirebaseConfig()
      .then((config) => loadGoogle(config, { choose: true }))
      .then(
        (opener) => setPopup({ open: opener }),
        () => {
          setPopup('failed')
          setFailure({ key: 'methods.reauth.google_off' })
        },
      )
  }, [])

  useEffect(() => {
    open.current = true
    if (proofs.google) load()
    return () => {
      open.current = false
    }
  }, [proofs.google, load])

  // Back on step 1 the cursor is where it was on the first visit.
  useEffect(() => {
    if (sentAt === null) passwordField.current?.focus()
  }, [sentAt])

  const longEnough = () => {
    if (isPasswordLongEnough(password)) return true
    setFailure({ key: 'account.password.short' })
    passwordField.current?.focus()
    return false
  }

  /** What any answer of `/me/password/first` or `/first/code` may say, whatever the proof. */
  const refused = (cause: unknown): boolean => {
    if (!(cause instanceof ApiError)) return false
    if (cause.code === 'PASSWORD_ALREADY_SET') onTaken()
    else if (cause.code === 'CHAT_NOT_LINKED') {
      setChat(false)
      setSentAt(null)
      setFailure({ key: 'pwset.chat_gone' })
    } else if (cause.code === 'CHAT_LINK_TOO_NEW') {
      setSentAt(null)
      setFailure({ key: 'error.CHAT_LINK_TOO_NEW' })
    } else return false
    return true
  }

  /** `from`: the button that asked for the code on step 1; on step 2 it was *Send Again*, and the code field is next. */
  const sendCode = async (from: RefObject<HTMLElement | null>) => {
    if (sentAt === null && !longEnough()) return
    setBusy('send')
    setFailure(null)
    try {
      await sendFirstPasswordCode()
      if (!open.current) return
      if (sentAt !== null) refocus.current = codeField
      setSentAt(Date.now())
      setCode('')
      setWrong(0)
    } catch (cause) {
      if (!open.current) return
      refocus.current = sentAt === null ? from : codeField
      if (!refused(cause)) setFailure({ key: cause instanceof ApiError && cause.status === 400 ? 'account.code.limit' : errorKey(cause) })
    }
    setBusy(null)
  }

  const continueWithGoogle = async () => {
    if (popup === 'loading') return
    if (popup === 'failed') {
      refocus.current = mainButton
      setFailure(null)
      setPopup('loading')
      load()
      return
    }
    if (!longEnough()) return
    setBusy('google')
    setFailure(null)
    try {
      const id_token = await popup.open()
      // Closed while the Google window was open: the answer counts for nothing.
      if (!open.current) return
      onDone(await setFirstPassword(password, { id_token }))
      return
    } catch (cause) {
      if (!open.current) return
      refocus.current = mainButton
      if (!(cause instanceof PopupClosed) && !refused(cause)) setFailure(googleProofFailure(cause, window.location.hostname))
    }
    setBusy(null)
  }

  const setWithCode = async () => {
    setBusy('set')
    setFailure(null)
    try {
      onDone(await setFirstPassword(password, { code }))
      return
    } catch (cause) {
      if (!open.current) return
      if (cause instanceof ApiError && cause.status === 400) {
        setWrong(wrong + 1)
        setFailure({ key: wrong + 1 >= CODE_TRIES ? 'pwset.code_used_up' : 'account.code.wrong' })
        // Selected, so that typing replaces it (a locked field takes none).
        if (wrong + 1 < CODE_TRIES) window.setTimeout(() => codeField.current?.select())
        else refocus.current = cancelButton
      } else {
        refocus.current = mainButton
        if (!refused(cause)) setFailure({ key: errorKey(cause) })
      }
    }
    setBusy(null)
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (sentAt !== null) void setWithCode()
    else if (proofs.google) void continueWithGoogle()
    else void sendCode(mainButton)
  }

  const message = failure ? t(failure.key, failure.params) : null

  if (!proofs.google && !chat) {
    return (
      <Dialog title={t('pwset.title')} onClose={onClose}>
        <ErrorLine message={message} />
        <p className="hint">{t('pwset.no_way')}</p>
        <div className="row-end">
          <button ref={mainButton} type="button" className="btn primary" onClick={onClose}>
            {t('share.done')}
          </button>
        </div>
      </Dialog>
    )
  }

  return (
    <Dialog title={t(sentAt === null ? 'pwset.title' : 'methods.reauth.title')} onClose={onClose}>
      <form className="dialog-form" onSubmit={submit} noValidate>
        {sentAt === null ? (
          <>
            <p className="hint">{t('pwset.text', { to: address })}</p>
            {/* For password managers: the name the new password belongs to. */}
            <input type="text" autoComplete="username" value={address} readOnly hidden />
            <fieldset className="plain-set" disabled={busy !== null}>
              <PasswordField
                ref={passwordField}
                label="account.password.new"
                autoComplete="new-password"
                value={password}
                onChange={(value) => {
                  setPassword(value)
                  setFailure(null)
                }}
                invalid={failure?.key === 'account.password.short'}
                hint={t('auth.password.hint')}
              />
            </fieldset>
          </>
        ) : (
          <CodeStep
            ref={codeField}
            sent={t('pwset.code_sent')}
            code={code}
            onCode={(value) => {
              setCode(value)
              setFailure(null)
            }}
            sentAt={sentAt}
            onResend={() => void sendCode(codeField)}
            busy={busy !== null}
            invalid={failure?.key === 'account.code.wrong'}
            locked={wrong >= CODE_TRIES}
            errorId={errorId}
          />
        )}
        <ErrorLine id={errorId} message={message} />
        {sentAt === null && proofs.google && chat && (
          <button ref={chatButton} type="button" className="btn text start" disabled={busy !== null} onClick={() => void sendCode(chatButton)}>
            {t('pwset.use_chat')}
          </button>
        )}
        {sentAt !== null && proofs.google && (
          <button
            type="button"
            className="btn text start"
            disabled={busy !== null}
            onClick={() => {
              setSentAt(null)
              setFailure(null)
            }}
          >
            {t('pwset.use_google')}
          </button>
        )}
        <div className="row-end">
          <button ref={cancelButton} type="button" className="btn plain" onClick={onClose}>
            {t('files.cancel')}
          </button>
          <button ref={mainButton} type="submit" className="btn primary" disabled={waiting || (sentAt !== null && (!isCodeComplete(code) || wrong >= CODE_TRIES))} aria-busy={waiting}>
            {waiting && <Icon name="spinner" size={16} className="spin" />}
            {t(sentAt !== null ? 'pwset.title' : proofs.google ? 'oauth.continue_google' : 'account.code.send')}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
