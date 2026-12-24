import { callout, copybox } from '../render/components.ts';
import { esc, T } from '../render/html.ts';
import type { Rendered } from '../render/pages.ts';
import { NEVER } from './guides/common.ts';
import { entities, html, type Ctx } from './inline.ts';
import { GUIDES } from './guides/index.ts';
import type { Availability, Bi2, Block, Guide, Section, Step } from './types.ts';

const AVAILABILITY: Record<Availability, [string, string, string]> = {
  works: ['ok', 'Works today', '现在就能用'],
  partial: ['warn', 'Partly tested', '部分已实测'],
  later: ['', 'Later', '以后'],
};

const TITLE_INDEX: Bi2 = ['Setup', '设置'];

const tx = ([en, zh]: Bi2, cx: Ctx): string => T(html(en, cx), html(zh, cx));
const chip = (a: Availability): string => {
  const [cls, en, zh] = AVAILABILITY[a];
  return `<span class="chip ${cls}">${T(en, zh)}</span>`;
};

const block = (b: Block, cx: Ctx): string => {
  if ('code' in b) return `<pre class="gcode" tabindex="0"><code>${b.code.map((l) => entities(esc(l))).join('\n')}</code></pre>`;
  if ('copy' in b) return copybox(b.copy.map((c) => ({ label: c.label && { en: c.label[0], zh: c.label[1] }, text: c.text })), entities);
  if ('list' in b) return `<ul class="glist">${b.list.map((li) => `<li>${tx(li, cx)}</li>`).join('')}</ul>`;
  return `<p>${tx(b, cx)}</p>`;
};

const steps = (list: Step[], cx: Ctx): string =>
  `<ol class="gsteps">${list.map((s) => `<li${s.id ? ` id="${s.id}"` : ''}><h3 class="h3">${tx(s.title, cx)}</h3>${s.body.map((b) => block(b, cx)).join('')}</li>`).join('')}</ol>`;

const faq = (list: [Bi2, Bi2, Block[]?][], cx: Ctx): string =>
  list.map(([q, a, more]) => `<section class="card qa" style="margin-bottom:12px"><h3 class="h3">${tx(q, cx)}</h3><div class="qa-a"><p>${tx(a, cx)}</p>${(more ?? []).map((b) => block(b, cx)).join('')}</div></section>`).join('');

function section(s: Section, cx: Ctx): string {
  const keep = s.secret ? `<div style="margin-top:16px">${callout('block', { en: 'Keep it secret', zh: '保密' }, { en: NEVER[0], zh: NEVER[1] })}</div>` : '';
  const inner = (s.blocks ?? []).map((b) => block(b, cx)).join('') + (s.steps ? steps(s.steps, cx) : '') + (s.faq ? faq(s.faq, cx) : '') + keep;
  return `<section class="sec" id="${s.id}"><div class="sec-h"><h2 class="title">${tx(s.title, cx)}</h2></div><div style="max-width:720px">${inner}</div></section>`;
}

const head = (title: string, lede: string, back: string): string =>
  `<header style="padding-block:40px 28px;max-width:720px">${back}<h1 class="display" style="margin-top:16px">${title}</h1><p class="lede" style="margin-top:12px">${lede}</p></header>`;

/** The decisions and requirements that approved a setup, linked even when they are closed. */
function approvedBy(g: Guide, cx: Ctx): string {
  if (!g.approvedBy.length) return '';
  const links = g.approvedBy.map((id) => `<a class="mono" href="${cx.root}${id.startsWith('R-') ? 'requirements/' : 'decisions/'}#${id}">${esc(id)}</a>`);
  return `<p class="small" style="margin:-12px 0 20px;max-width:720px">${T('Approved by', '批准依据')}: ${links.join(' · ')}</p>`;
}

export function setupPage(g: Guide): Rendered {
  const cx: Ctx = { root: '../../', setup: '../' };
  const status = g.status ? `<div style="max-width:720px">${callout('risk', { en: g.status.title[0], zh: g.status.title[1] }, { en: g.status.text[0], zh: g.status.text[1] })}</div>` : '';
  const back = `<p class="small" style="margin:0"><a href="../">${T('‹ All setup guides', '‹ 全部设置指南')}</a> ${chip(g.availability)}</p>`;
  const main = `<main id="main" class="wrap guide">${head(tx(g.title, cx), tx(g.lede, cx), back)}${approvedBy(g, cx)}${status}
${g.sections.map((s) => section(s, cx)).join('\n')}
<p class="small" style="margin-top:24px"><a href="../">${T('‹ All setup guides', '‹ 全部设置指南')}</a></p></main>`;
  return { page: { path: `/setup/${g.slug}/`, nav: 'setup', title: { en: g.title[0], zh: g.title[1] } }, main };
}

export function setupIndex(): Rendered {
  const cx: Ctx = { root: '../', setup: '' };
  const cards = GUIDES.map((g) => {
    const shortcut = g.shortcut ? `<p class="small" style="margin:10px 0 0"><a href="${g.slug}/#${g.shortcut.step}">${tx(g.shortcut.label, cx)} ›</a></p>` : '';
    return `<article class="card gcard"><div style="display:flex;gap:8px;align-items:center;margin-bottom:8px">${chip(g.availability)}</div><h3 class="h3"><a href="${g.slug}/" class="gcard-a">${tx(g.title, cx)}</a></h3><p class="sub" style="margin:6px 0 0">${tx(g.blurb, cx)}</p>${shortcut}</article>`;
  }).join('');
  const lede = T(
    'Everything you set up yourself, kept after the decisions that asked for it are closed: Telegram pairing, Google sign-in, ffmpeg, the settings files and the install. Each page says what it is for, which decision approved it, the steps, where each value goes, how to check it and what common errors mean. They hold only generic steps and placeholders; you never type a secret on this website.',
    '所有需要你自己动手设置的事项，即使当初要求它的决策已经关闭也一直保留在这里：Telegram 配对、Google 登录、ffmpeg、设置文件和安装。每页都写明用途、哪个决策批准了它、步骤、每个值放在哪里、怎么检查、常见错误是什么意思。这里只有通用步骤和占位符；你不会在这个网站上输入任何秘密。',
  );
  const where = callout('info', { en: 'Where the secrets go', zh: '秘密放在哪里' }, { en: 'In /opt/cloud_home/.env on the box, readable by the service user alone (or, when running from source, in files in ~/.config/cloud_home/ with mode 600). Never in a chat, an issue or the repository.', zh: '放在设备上的 /opt/cloud_home/.env 里，只有服务用户能读（从源码运行时，则放在 ~/.config/cloud_home/ 里权限为 600 的文件中）。绝不放进聊天、议题或代码仓库。' });
  const wiki = `<p class="small" style="margin-top:20px">${T('The same pages are in the wiki on GitHub, generated from one source.', '同样的页面也在 GitHub 的 wiki 里，由同一份源文件生成。')}</p>`;
  const main = `<main id="main" class="wrap">${head(T(...TITLE_INDEX), lede, '')}<div style="max-width:720px">${where}</div><div class="grid g2" style="margin-top:24px">${cards}</div>${wiki}</main>`;
  return { page: { path: '/setup/', nav: 'setup', title: { en: TITLE_INDEX[0], zh: TITLE_INDEX[1] } }, main };
}
