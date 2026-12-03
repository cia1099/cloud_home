import type { Options } from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import rehypeKatex from 'rehype-katex'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'

/**
 * The GitHub-flavoured allow-list, plus the two classes remark-math puts on its `<code>` placeholders.
 * Raw HTML in the source is never parsed (no rehype-raw), so this list is the second wall, not the only one.
 */
const schema: typeof defaultSchema = {
  ...defaultSchema,
  // remark-rehype already gives footnote ids and links their `user-content-` prefix; the sanitizer would prefix only the ids and break the links.
  clobberPrefix: '',
  attributes: {
    ...defaultSchema.attributes,
    code: [...(defaultSchema.attributes?.code ?? []), ['className', 'math-inline', 'math-display']],
  },
}

export const remarkPlugins: NonNullable<Options['remarkPlugins']> = [remarkGfm, remarkMath]

/**
 * Sanitise first, then let KaTeX and the highlighter add their markup: both only emit elements and classes
 * they generate from escaped text, and KaTeX runs with its default `trust: false` (no `\href`/`\url` to javascript:).
 */
export const rehypePlugins: NonNullable<Options['rehypePlugins']> = [
  [rehypeSanitize, schema],
  [rehypeKatex, { throwOnError: false }],
  [rehypeHighlight, { detect: false, ignoreMissing: true }],
]
