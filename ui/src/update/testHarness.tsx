import type { ReactNode } from 'react'
import { vi } from 'vitest'
import { formatBytes, formatDate, formatShortDate, pluralKey, translate, type Locale } from '../i18n/locale'
import { I18nContext, type I18n } from '../i18n/useI18n'
import { SessionContext, type SessionApi } from '../session/useSession'
import { ToastContext, type ToastOptions } from '../toast/useToast'
import { AdminContext, type AdminApi } from './useAdmin'
import { UpdateContext, type UpdateApi } from './useUpdateStatus'

export const i18n = (locale: Locale): I18n => ({
  locale,
  setLocale: () => undefined,
  t: (key, params) => translate(locale, key, params),
  bytes: (n) => formatBytes(locale, n),
  date: (iso) => formatDate(locale, iso),
  shortDate: (iso) => formatShortDate(locale, iso),
  tn: (base, n, params) => translate(locale, pluralKey(locale, base, n), { n, ...params }),
})

/** `<dialog>` has no modal support in happy-dom; this is enough for the Dialog component. */
export function stubDialog(): void {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open')
  }
}

export interface Harness {
  toasts: ToastOptions[]
  admin: AdminApi
  update: UpdateApi
}

const noop = () => undefined

export function makeHarness(over: { admin?: Partial<AdminApi>; update?: Partial<UpdateApi> } = {}): Harness {
  return {
    toasts: [],
    admin: { access: { state: 'unlocked', password: 'pw' }, unlock: vi.fn(async () => undefined), lock: vi.fn(), recheck: vi.fn(), requestUnlock: vi.fn(async () => true), ...over.admin },
    update: { status: null, error: null, refresh: noop, setStatus: noop, ...over.update },
  }
}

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
