import type { ReactNode } from 'react'
import { Icon } from '../components/Icon'
import { LanguageSwitch } from '../components/LanguageSwitch'
import { useI18n } from '../i18n/useI18n'
import './shared-folder.css'

/** The top bar of every public page: the product's name and the language switch. */
export function BrandBar() {
  const { t } = useI18n()
  return (
    <div className="sf-brand">
      <span className="logo" aria-hidden="true">
        <Icon name="cloud" size={18} />
      </span>
      <span className="sf-product">{t('app.name')}</span>
      <LanguageSwitch className="sf-lang" />
    </div>
  )
}

/** A centred card under the bar (`wide` makes room for an embedded viewer): a single shared file, a status, loading. */
export function PublicFrame({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  const { t } = useI18n()
  return (
    <div className="auth">
      <div className="public-top">
        <BrandBar />
      </div>
      <main className={wide ? 'auth-card wide' : 'auth-card'} aria-label={t('app.name')}>
        {children}
      </main>
    </div>
  )
}
