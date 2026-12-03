import { lazy, Suspense, type ComponentProps } from 'react'
import { useI18n } from '../i18n/useI18n'

// pdf.js and its worker are heavy: they load only when a PDF is opened.
const PdfViewer = lazy(() => import('./PdfViewer'))

export function LazyPdfViewer(props: ComponentProps<typeof PdfViewer>) {
  const { t } = useI18n()
  return (
    <Suspense fallback={<div className="pv-img loading" role="status" aria-label={t('loading')} />}>
      <PdfViewer {...props} />
    </Suspense>
  )
}
