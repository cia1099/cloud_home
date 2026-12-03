import { lazy, Suspense, type ComponentProps } from 'react'
import { useI18n } from '../../i18n/useI18n'

// The Markdown renderer (with KaTeX and the highlighter) loads only when a Markdown file is opened; mermaid loads on the first diagram.
const MarkdownDocument = lazy(() => import('./MarkdownDocument'))

export function LazyMarkdownDocument(props: ComponentProps<typeof MarkdownDocument>) {
  const { t } = useI18n()
  return (
    <Suspense fallback={<div className="pv-img loading" role="status" aria-label={t('loading')} />}>
      <MarkdownDocument {...props} />
    </Suspense>
  )
}
