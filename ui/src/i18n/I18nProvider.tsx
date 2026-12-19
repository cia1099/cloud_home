import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { setApiLanguage } from '../api/client'
import { formatBytes, formatDate, formatShortDate, initialLocale, pluralKey, rememberLocale, translate, type Locale } from './locale'
import { I18nContext, type I18n } from './useI18n'

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    const first = initialLocale()
    setApiLanguage(first) // before any child effect asks the API for something
    return first
  })

  // The html lang attribute selects the CJK glyph variant (R-005).
  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  const setLocale = useCallback((next: Locale) => {
    rememberLocale(next)
    setApiLanguage(next)
    setLocaleState(next)
  }, [])

  const value = useMemo<I18n>(
    () => ({
      locale,
      setLocale,
      t: (key, params) => translate(locale, key, params),
      bytes: (n) => formatBytes(locale, n),
      date: (iso) => formatDate(locale, iso),
      shortDate: (iso) => formatShortDate(locale, iso),
      tn: (base, n, params) => translate(locale, pluralKey(locale, base, n), { n, ...params }),
    }),
    [locale, setLocale],
  )
  return <I18nContext value={value}>{children}</I18nContext>
}
