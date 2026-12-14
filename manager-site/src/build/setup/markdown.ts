import { NEVER } from './guides/common.ts';
import { GUIDES } from './guides/index.ts';
import { markdown } from './inline.ts';
import type { Block, Guide, Section } from './types.ts';

/** The wiki is English only, like every other page in wiki/. */
const WIKI_INDEX = 'Setup';
const GENERATED = '<!-- Generated from manager-site/src/build/setup/ by `bun run build:wiki`. Edit the source, not this file. -->';
const AVAILABILITY = { works: 'Works today', coming: 'Coming: not built yet', later: 'Later' };

const wikiName = (slug: string): string => {
  const g = GUIDES.find((x) => x.slug === slug);
  if (!g) throw new Error(`unknown guide "${slug}" in a setup: link`);
  return g.wiki;
};
const md = (text: string): string => markdown(text, wikiName);

const block = (b: Block): string => {
  if ('code' in b) return `\`\`\`sh\n${b.code.join('\n')}\n\`\`\``;
  if ('copy' in b) return b.copy.map((c) => `${c.label ? `**${md(c.label[0])}**\n\n` : ''}\`\`\`sh\n${c.text}\n\`\`\``).join('\n\n');
  if ('list' in b) return b.list.map(([en]) => `- ${md(en)}`).join('\n');
  return md(b[0]);
};

function section(s: Section): string {
  const parts = [`## ${md(s.title[0])}`];
  for (const b of s.blocks ?? []) parts.push(block(b));
  for (const [i, st] of (s.steps ?? []).entries()) parts.push(`### ${i + 1}. ${md(st.title[0])}`, ...st.body.map(block));
  for (const [q, a] of s.faq ?? []) parts.push(`**${md(q[0])}**`, md(a[0]));
  if (s.secret) parts.push(`> **Keep it secret.** ${NEVER[0]}`);
  return parts.join('\n\n');
}

function page(g: Guide): string {
  const approved = g.approvedBy.length ? ` Approved by ${g.approvedBy.map((id) => md(`[${id}](id:${id})`)).join(', ')}.` : '';
  const parts = [GENERATED, `# ${md(g.title[0])}`, `*${AVAILABILITY[g.availability]}.*${approved}`];
  if (g.status) parts.push(`> **${g.status.title[0]}.** ${md(g.status.text[0])}`);
  parts.push(md(g.lede[0]), ...g.sections.map(section), `Back to [Setup](${WIKI_INDEX}).`);
  return `${parts.join('\n\n')}\n`;
}

function index(): string {
  const rows = GUIDES.map((g) => `| [${md(g.title[0])}](${g.wiki}) | ${AVAILABILITY[g.availability]} | ${md(g.blurb[0])} |`);
  return `${[
    GENERATED,
    '# Setup',
    'Everything you set up yourself, kept after the decisions that asked for it are closed. Each page says what it is for, which decision approved it, the steps, where each value goes, how to check it and what common errors mean. They hold only generic steps and placeholders: never write a secret in a chat, an issue or this wiki, only in the files on the box.',
    ['| Page | State | What it covers |', '|---|---|---|', ...rows].join('\n'),
    'The same pages are on the [report site](https://report.cia1099.cloudns.ch/setup/), generated from one source.',
  ].join('\n\n')}\n`;
}

/** wiki page name (without .md) -> Markdown, for every generated page. */
export const wikiPages = (): Map<string, string> => new Map([[WIKI_INDEX, index()], ...GUIDES.map((g): [string, string] => [g.wiki, page(g)])]);
