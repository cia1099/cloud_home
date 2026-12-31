import { useEffect, useRef } from 'react'
import { useI18n } from '../i18n/useI18n'
import { MediaSection } from '../settings/MediaSection'
import { BackLink } from '../components/BackLink'
import { usePageTitle } from '../shell/usePageTitle'

/** Settings → Video and Audio (R-076, R-127). */
export function MediaPage() {
  const { t } = useI18n()
  const heading = useRef<HTMLHeadingElement>(null)

  // The row that led here is far down Settings: the focus moves to the heading of this page.
  useEffect(() => heading.current?.focus(), [])

  usePageTitle(t('md.title'))

  return (
    <div className="page">
      <BackLink />
      <h1 className="h1" tabIndex={-1} ref={heading}>
        {t('md.title')}
      </h1>
      <MediaSection />
    </div>
  )
}
