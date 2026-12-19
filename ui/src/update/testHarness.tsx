import type { ReactNode } from 'react'
import type { Locale } from '../i18n/locale'
import { I18nContext } from '../i18n/useI18n'
import { SessionContext, type SessionApi } from '../session/useSession'
import { ToastContext } from '../toast/useToast'
import { i18n, type Harness } from './testSupport'
import { AdminContext } from './useAdmin'
import { UpdateContext } from './useUpdateStatus'

const session = (id: string): SessionApi =>
  ({ session: { phase: 'authed', user: { id, username: 'x' } } }) as unknown as SessionApi // a test double: only `session` is read

/** Everything the update and administration screens read from context. */
export function Providers({ locale = 'en', self = 'u1', harness, children }: { locale?: Locale; self?: string; harness: Harness; children: ReactNode }) {
  return (
    <I18nContext value={i18n(locale)}>
      <SessionContext value={session(self)}>
        <ToastContext value={(toast) => harness.toasts.push(toast)}>
          <AdminContext value={harness.admin}>
            <UpdateContext value={harness.update}>{children}</UpdateContext>
          </AdminContext>
        </ToastContext>
      </SessionContext>
    </I18nContext>
  )
}
