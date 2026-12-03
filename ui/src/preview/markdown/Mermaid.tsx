import { useEffect, useId, useState } from 'react'
import { useI18n } from '../../i18n/useI18n'

// Mermaid draws one diagram at a time; queue them so a live preview cannot interleave two renders.
let queue: Promise<unknown> = Promise.resolve()

function draw(id: string, source: string, dark: boolean): Promise<string> {
  const run = queue.then(async () => {
    // Loaded on first use: mermaid is large and most documents have no diagram.
    const { default: mermaid } = await import('mermaid')
    // `strict` makes mermaid sanitise labels and refuse click handlers, so the SVG it returns is inert.
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: dark ? 'dark' : 'default' })
    return (await mermaid.render(id, source)).svg
  })
  queue = run.catch(() => undefined)
  return run
}

type Drawing = { source: string; svg: string | null }

/** A fenced `mermaid` block drawn as an SVG diagram; when the source is not valid it stays readable as code. */
export function Mermaid({ source }: { source: string }) {
  const { t } = useI18n()
  const id = `mmd-${useId().replace(/[^a-z0-9]/gi, '')}`
  const [drawing, setDrawing] = useState<Drawing | null>(null)

  useEffect(() => {
    let current = true
    const dark = document.documentElement.dataset.theme === 'dark'
    draw(id, source, dark).then(
      (svg) => current && setDrawing({ source, svg }),
      () => {
        // A failed render leaves its error graphic in the page; remove it.
        document.getElementById(`d${id}`)?.remove()
        if (current) setDrawing({ source, svg: null })
      },
    )
    return () => {
      current = false
    }
  }, [id, source])

  if (drawing?.svg && drawing.source === source) {
    return <div className="md-mermaid" role="img" aria-label={t('md.diagram')} dangerouslySetInnerHTML={{ __html: drawing.svg }} />
  }
  return (
    <div className="md-mermaid-pending">
      {drawing && drawing.source === source && <p className="hint">{t('md.diagram.error')}</p>}
      <pre>
        <code>{source}</code>
      </pre>
    </div>
  )
}
