import { useEffect } from 'react'
import { useI18n } from '../i18n/useI18n'

/** The window is named after what it shows, "{title} – Cloud Home"; `null` while that is not known yet. */
export function usePageTitle(title: string | null) {
  const { t } = useI18n()
  useEffect(() => {
    if (!title) return
    const app = t('app.name')
    document.title = `${title} – ${app}`
    return () => {
      document.title = app
    }
  }, [title, t])
}
