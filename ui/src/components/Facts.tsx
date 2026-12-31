import type { ReactNode } from 'react'
import { formatNumber } from '../i18n/locale'
import { useI18n } from '../i18n/useI18n'

/** The list of facts in a dialog: one card, a line per fact or disclosure. */
export function Facts({ children }: { children: ReactNode }) {
  return <div className="facts">{children}</div>
}

/** One fact; a null value is still being counted and shows as a grey bar. */
export function Fact({ label, value, sub }: { label: string; value: number | string | null; sub?: ReactNode }) {
  const { locale } = useI18n()
  return (
    <dl className="fact">
      <dt>{label}</dt>
      {value === null ? <dd className="wait" aria-hidden="true" /> : <dd>{typeof value === 'number' ? formatNumber(locale, value) : value}</dd>}
      {sub && <dd className="d">{sub}</dd>}
    </dl>
  )
}
