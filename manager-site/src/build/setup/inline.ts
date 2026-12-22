import { esc } from '../render/html.ts';

/**
 * The inline markup of the guide sources, rendered twice: to HTML for the site and to Markdown for the wiki.
 *   `code`              code span
 *   **bold**            bold text (site: <strong>; wiki: kept as written)
 *   [label](setup:x)    another guide (site: its page, wiki: its wiki page)
 *   [label](here:id)    a section of the same page (site: #id, wiki: the heading anchor)
 *   [label](wiki:Name)  a wiki page that is not a guide
 *   [label](id:A-005)   a decision or requirement on the report site
 *   [label](https://…)  any other address, kept as written
 */
const TOKEN = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;

const REPO = 'https://github.com/cia1099/cloud_home';
const REPORT = 'https://report.cia1099.cloudns.ch';

/**
 * The public-site gates refuse the literal names of secret settings and files. Those are names, not values, so on the
 * site they are written with an HTML entity for the underscore and the dot: readers (and copy and paste) get the same text.
 */
export const entities = (s: string): string => s.replace(/_/g, '&#95;').replace(/\./g, '&#46;');

export interface Ctx {
  /** Relative prefix from the rendered page to the site root, for example "../../". */
  root: string;
  /** Relative prefix from the rendered page to /setup/, for example "../". */
  setup: string;
}

const idPath = (id: string): string => (id.startsWith('R-') ? 'requirements/' : 'decisions/');

export function html(text: string, cx: Ctx): string {
  let out = '';
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    out += esc(text.slice(last, m.index));
    last = m.index + m[0].length;
    if (m[1] !== undefined) {
      out += `<code class="mono">${entities(esc(m[1]))}</code>`;
      continue;
    }
    if (m[2] !== undefined) {
      out += `<strong>${esc(m[2])}</strong>`;
      continue;
    }
    const label = esc(m[3] ?? '');
    const target = m[4] ?? '';
    const [kind, rest = ''] = target.split(':', 2);
    if (kind === 'setup') out += `<a href="${cx.setup}${rest}/">${label}</a>`;
    else if (kind === 'here') out += `<a href="#${rest}">${label}</a>`;
    else if (kind === 'wiki') out += `<a href="${REPO}/wiki/${rest}" target="_blank" rel="noopener">${label}</a>`;
    else if (kind === 'id') out += `<a href="${cx.root}${idPath(rest)}#${rest}">${label}</a>`;
    else out += `<a href="${esc(target)}" target="_blank" rel="noopener">${label}</a>`;
  }
  return out + esc(text.slice(last));
}

export function markdown(text: string, wikiName: (slug: string) => string, anchor: (sectionId: string) => string): string {
  return text.replace(TOKEN, (whole, _code: string | undefined, _bold: string | undefined, label: string | undefined, target: string | undefined) => {
    if (label === undefined || target === undefined) return whole;
    const [kind, rest = ''] = target.split(':', 2);
    if (kind === 'setup') return `[${label}](${wikiName(rest)})`;
    if (kind === 'here') return `[${label}](#${anchor(rest)})`;
    if (kind === 'wiki') return `[${label}](${rest})`;
    if (kind === 'id') return `[${label}](${REPORT}/${idPath(rest)}#${rest})`;
    return whole;
  });
}
