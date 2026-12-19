import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { adminRefusal, verifyAdmin } from '../api/admin'
import { Dialog } from '../components/Dialog'
import { useI18n } from '../i18n/useI18n'
import { PasswordForm } from './PasswordGate'
import { accessFromRefusal, AdminContext, type AdminAccess, type AdminApi, type UnlockReason } from './useAdmin'

/**
 * The box has one shared administrator password, not per-user admin rights (spec/backend.md). It is asked
 * for where it is needed (the Administration page, the update settings, Install Anyway) and kept in memory
 * for this tab only: never in storage, never in the URL. This provider also owns the one unlock sheet.
 */
export function AdminProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const [access, setAccess] = useState<AdminAccess>({ state: 'checking' })
  const [sheet, setSheet] = useState<UnlockReason | null>(null)
  const settle = useRef<((unlocked: boolean) => void) | null>(null)

  const probe = useCallback((signal?: AbortSignal) => {
    // No password: the box answers with the refusal that applies to this caller, or asks for the password.
    verifyAdmin('', signal).then(
      () => undefined,
      (cause: unknown) => {
        if (signal?.aborted) return
        const refusal = adminRefusal(cause)
        setAccess(refusal ? accessFromRefusal(refusal) : { state: 'locked' })
      },
    )
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    probe(controller.signal)
    return () => controller.abort()
  }, [probe])

  const unlock = useCallback(async (password: string) => {
    try {
      await verifyAdmin(password)
    } catch (cause) {
      const refusal = adminRefusal(cause)
      if (refusal) setAccess(accessFromRefusal(refusal))
      throw cause
    }
    setAccess({ state: 'unlocked', password })
  }, [])

  const lock = useCallback(() => setAccess({ state: 'locked' }), [])
  const recheck = useCallback(() => {
    setAccess({ state: 'checking' })
    probe()
  }, [probe])

  const close = useCallback((unlocked: boolean) => {
    settle.current?.(unlocked)
    settle.current = null
    setSheet(null)
  }, [])

  const requestUnlock = useCallback(
    (reason: UnlockReason) =>
      new Promise<boolean>((resolve) => {
        settle.current = resolve
        setSheet(reason)
      }),
    [],
  )

  const value = useMemo<AdminApi>(() => ({ access, unlock, lock, recheck, requestUnlock }), [access, unlock, lock, recheck, requestUnlock])
  return (
    <AdminContext value={value}>
      {children}
      {sheet && (
        <Dialog title={t('pw.title')} onClose={() => close(false)}>
          <PasswordForm
            text={sheet === 'force' ? 'pw.x_force' : 'pw.x_settings'}
            onSubmit={async (password) => {
              await unlock(password)
              close(true)
            }}
            onCancel={() => close(false)}
          />
        </Dialog>
      )}
    </AdminContext>
  )
}
