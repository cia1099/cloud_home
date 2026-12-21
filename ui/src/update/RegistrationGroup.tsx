import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { adminRefusal, fetchRegistration, isPasswordError, setRegistration, type RegistrationMode } from '../api/admin'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import type { MessageKey } from '../i18n/messages/en'
import { useToast } from '../toast/useToast'
import { useAdmin } from './useAdmin'

const MODES: readonly { mode: RegistrationMode; label: MessageKey; line: MessageKey }[] = [
  { mode: 'open', label: 'ad.rg_open', line: 'ad.rg_open_x' },
  { mode: 'approval', label: 'ad.rg_appr', line: 'ad.rg_appr_x' },
  { mode: 'closed', label: 'ad.rg_closed', line: 'ad.rg_closed_x' },
]

/** The "New Accounts" group of the Administration page (R-117): who may create an account, applied at once with an Undo toast; switching to Open asks first. */
export function RegistrationGroup({ password, online }: { password: string; online: boolean }) {
  const { t } = useI18n()
  const toast = useToast()
  const { recheck } = useAdmin()
  const titleId = useId()
  const [mode, setMode] = useState<RegistrationMode | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const current = useRef<RegistrationMode | null>(null)
  const rows = useRef<(HTMLButtonElement | null)[]>([])

  const store = useCallback((next: RegistrationMode) => {
    current.current = next
    setMode(next)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    fetchRegistration(password, controller.signal).then(store, (cause: unknown) => {
      if (controller.signal.aborted) return
      if (isPasswordError(cause) || adminRefusal(cause)) recheck()
    })
    return () => controller.abort()
  }, [password, recheck, store])

  if (mode === null) return null

  const choose = async (next: RegistrationMode, undoing = false) => {
    if (busy || next === current.current) return
    setBusy(true)
    setFailed(false)
    try {
      const previous = current.current ?? next
      store(await setRegistration(password, next))
      if (!undoing) {
        const label = MODES.find((m) => m.mode === next)?.label ?? 'ad.rg_open'
        toast({ text: t('ad.rg_toast', { mode: t(label) }), action: { label: t('files.undo'), run: () => void choose(previous, true) } })
      }
    } catch (cause) {
      if (isPasswordError(cause) || adminRefusal(cause)) recheck()
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const onKey = (event: KeyboardEvent, index: number) => {
    const step = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 0
    if (step === 0) return
    event.preventDefault()
    const target = (index + step + MODES.length) % MODES.length
    rows.current[target]?.focus()
    if (MODES[target].mode === 'open') setConfirming(true)
    else void choose(MODES[target].mode)
  }

  return (
    <section aria-labelledby={titleId}>
      <div className="au-gl">
        <h2 id={titleId} className="group-label">
          {t('ad.rg_title')}
        </h2>
      </div>
      {mode === 'open' && (
        <p className="au-note au-rg-note" role="status">
          <Icon name="alert" size={18} />
          <span className="grow">{t('ad.rg_notice')}</span>
        </p>
      )}
      <div className="cell-list" role="radiogroup" aria-labelledby={titleId}>
        {MODES.map((m, index) => (
          <button
            key={m.mode}
            ref={(el) => {
              rows.current[index] = el
            }}
            type="button"
            role="radio"
            aria-checked={mode === m.mode}
            tabIndex={mode === m.mode ? 0 : -1}
            disabled={!online || busy}
            className="cell au-rg-row"
            onClick={() => (m.mode === 'open' && mode !== 'open' ? setConfirming(true) : void choose(m.mode))}
            onKeyDown={(event) => onKey(event, index)}
          >
            <span className="upd-grow">
              <span className="lbl upd-block">{t(m.label)}</span>
              <span className="hint upd-block">{t(m.line)}</span>
            </span>
            {mode === m.mode && <Icon name="check" size={20} className="au-rg-check" />}
          </button>
        ))}
      </div>
      {failed && (
        <p className="au-rg-err" role="alert">
          {t('ad.rg_err')}
        </p>
      )}
      <p className="au-fine au-rg-foot">{t('ad.rg_foot')}</p>
      {confirming && (
        <ConfirmDialog
          title={t('ad.rg_confirm_title')}
          text={t('ad.rg_confirm_text')}
          confirmLabel={t('ad.rg_confirm_ok')}
          onConfirm={() => choose('open')}
          onClose={() => setConfirming(false)}
        />
      )}
    </section>
  )
}
