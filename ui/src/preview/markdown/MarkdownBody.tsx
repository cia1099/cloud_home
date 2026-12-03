import { isValidElement, memo, useEffect, useMemo, useState, type MouseEvent, type ReactElement, type ReactNode } from 'react'
import Markdown, { type Components } from 'react-markdown'
import 'katex/dist/katex.min.css'
import { useI18n } from '../../i18n/useI18n'
import { Mermaid } from './Mermaid'
import { rehypePlugins, remarkPlugins } from './pipeline'
import './markdown.css'

interface Props {
  text: string
  /** Maps a relative image path to a URL, or null when it names no file; absent where there is no folder to look in. */
  resolveImage?: (src: string) => Promise<string | null>
}

type CodeElement = ReactElement<{ className?: string; children?: ReactNode }>

/** An image: remote ones load as they are, relative ones are looked up next to the document, and a miss shows the alt text. */
function Image({ src, alt, resolve }: { src: string | undefined; alt: string | undefined; resolve?: Props['resolveImage'] }) {
  const remote = !!src && /^(https?:)?\/\//i.test(src)
  const [found, setFound] = useState<{ src: string; url: string | null } | null>(null)

  useEffect(() => {
    if (!src || remote || !resolve) return
    let current = true
    resolve(src).then(
      (url) => current && setFound({ src, url }),
      () => current && setFound({ src, url: null }),
    )
    return () => {
      current = false
    }
  }, [src, remote, resolve])

  const url = remote ? src : found !== null && found.src === src ? found.url : null
  if (url) return <img src={url} alt={alt ?? ''} loading="lazy" decoding="async" />
  return <span className="md-img-missing">{alt || src}</span>
}

function scrollToAnchor(event: MouseEvent<HTMLAnchorElement>, href: string) {
  event.preventDefault()
  const id = decodeURIComponent(href.slice(1))
  const target = Array.from(event.currentTarget.ownerDocument.querySelectorAll('[id]')).find((el) => el.id === id)
  target?.scrollIntoView({ block: 'start' })
}

/** The rendered document. Everything that could be unsafe is removed by the pipeline; this only decides how to show what is left. */
export const MarkdownBody = memo(function MarkdownBody({ text, resolveImage }: Props) {
  const { t } = useI18n()
  const components = useMemo<Components>(
    () => ({
      a: ({ href, children }) => {
        if (href?.startsWith('#')) {
          return (
            <a href={href} onClick={(event) => scrollToAnchor(event, href)}>
              {children}
            </a>
          )
        }
        // A relative link would navigate the app away; only absolute web and mail links are live.
        if (!href || !/^(https?:|mailto:)/i.test(href)) return <span className="md-dead-link">{children}</span>
        return (
          <a href={href} target="_blank" rel="noopener noreferrer">
            {children}
          </a>
        )
      },
      img: ({ src, alt }) => <Image src={typeof src === 'string' ? src : undefined} alt={alt} resolve={resolveImage} />,
      pre: ({ children }) => {
        const code = isValidElement(children) ? (children as CodeElement) : null
        const source = code?.props.children
        if (code && typeof source === 'string' && /(^|\s)language-mermaid(\s|$)/.test(code.props.className ?? '')) return <Mermaid source={source.replace(/\n$/, '')} />
        return <pre>{children}</pre>
      },
    }),
    [resolveImage],
  )

  return (
    <Markdown
      remarkPlugins={remarkPlugins}
      rehypePlugins={rehypePlugins}
      components={components}
      remarkRehypeOptions={{ footnoteLabel: t('md.footnotes'), footnoteBackLabel: (index) => t('md.footnote_back', { n: index + 1 }) }}
    >
      {text}
    </Markdown>
  )
})
