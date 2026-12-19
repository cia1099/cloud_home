import { createContext, useContext } from 'react'
import type { Locale, PluralBase } from './locale'
import type { MessageKey } from './messages/en'

export interface I18n {
  locale: Locale
  setLocale: (locale: Locale) => void
  t: (key: MessageKey, params?: Record<string, string | number>) => string
  bytes: (n: number) => string
  date: (iso: string) => string
  /** Month and day only. */
  shortDate: (iso: string) => string
  /** Translates the `.one` / `.other` form of `base` that fits `n`; `{n}` is filled in. */
  tn: (base: PluralBase, n: number, params?: Record<string, string | number>) => string
}

export const I18nContext = createContext<I18n | null>(null)

export function useI18n(): I18n {
  const value = useContext(I18nContext)
  if (!value) throw new Error('useI18n outside I18nProvider')
  return value
}
