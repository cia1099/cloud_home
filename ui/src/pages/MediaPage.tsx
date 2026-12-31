import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import { MediaSection } from '../settings/MediaSection'

/** Settings → Video and Audio (R-076, R-127). */
export function MediaPage() {
  const { t } = useI18n()
  const heading = useRef<HTMLHeadingElement>(null)

  // The row that led here is far down Settings: the focus moves to the heading, which also brings the top of this page into view.
  useEffect(() => heading.current?.focus(), [])

  useEffect(() => {
    const before = document.title
    document.title = `${t('md.title')} – ${t('app.name')}`
    return () => {
      document.title = before
    }
  }, [t])

  return (
    <div className="page">
      <Link className="chat-back" to="/settings">
        <Icon name="chevL" size={16} />
        {t('settings.title')}
      </Link>
      <h1 className="h1" tabIndex={-1} ref={heading}>
        {t('md.title')}
      </h1>
      <MediaSection />
    </div>
  )
}
