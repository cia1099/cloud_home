import { answerQuestionUrl } from '../../shared/issue.ts';
import { ROLES, type Role } from '../../shared/i18n.ts';
import { ic } from '../../shared/icons.ts';
import type { Question } from '../questions.ts';
import type { Site } from '../site.ts';
import { D, esc, plainBi, t, T } from './html.ts';

const roleName = (r: string): string => ((ROLES as readonly string[]).includes(r) ? t(`role.${r as Role}`) : esc(r));
const blockingChip = (): string => `<span class="chip warn">${T('Blocking', '阻塞中')}</span>`;
/** Open questions, blocking first, then by id. */
export const openQuestions = (site: Site): Question[] =>
  site.questions.filter((q) => q.state === 'open').sort((a, b) => Number(b.blocking) - Number(a.blocking) || a.id.localeCompare(b.id, 'en', { numeric: true }));

function card(q: Question): string {
  const opts = q.options.length ? `<dt>${T('Options', '选项')}</dt><dd><ul style="margin:0;padding-left:18px">${q.options.map((o) => `<li>${esc(o)}</li>`).join('')}</ul></dd>` : '';
  const ctx = q.context ? `<dt>${T('Context', '背景')}</dt><dd>${esc(q.context)}</dd>` : '';
  return `<article class="card dcard rv" id="${q.id}"><div class="dh"><span class="hash" style="height:24px">${q.id}</span><span class="small">${T('Asked by', '提问者')} ${roleName(q.role)}</span>${q.blocking ? blockingChip() : ''}</div><h3>${esc(q.text)}</h3><dl class="dl">${ctx}${opts}<dt>${T('Default in use', '当前默认')}</dt><dd>${esc(q.defaultInUse)}</dd></dl><div class="dact"><a class="btn btn-pri btn-lg" href="${esc(answerQuestionUrl(q.id, q.text))}" target="_blank" rel="noopener">${ic('check')}${T('Answer', '回答')}</a><p class="note">${T('Opens a pre-filled issue on GitHub. Nothing is sent until you press Submit there.', '在 GitHub 上打开预填好的议题。你按下提交之前不会发送任何内容。')}</p></div></article>`;
}

function answered(q: Question): string {
  return `<li><span class="hash">${q.id}</span><div><b>${esc(q.text)}</b><div class="small">${q.answeredOn ? `${D(q.answeredOn)} · ` : ''}${q.answer ? esc(q.answer) : T('Answered', '已回答')}</div></div></li>`;
}

/** Decisions page: "Questions from the team", grouped by requirement, plus the collapsed Answered list. */
export function questionsSection(site: Site): string {
  const open = openQuestions(site);
  const done = site.questions.filter((q) => q.state === 'answered');
  const reqs = [...new Set(open.map((q) => q.req))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const groups = reqs
    .map((r) => {
      const title = site.spec.reqs.find((x) => x.id === r)?.title;
      return `<h3 class="h3" style="margin:28px 0 12px"><span class="hash">${r}</span> ${title ? plainBi(title) : ''}</h3>${open.filter((q) => q.req === r).map(card).join('')}`;
    })
    .join('');
  const body = open.length
    ? groups
    : `<div class="card allclear"><span class="k-ic ok-ic">${ic('check')}</span><h3 class="h3">${T('No open questions', '没有待回答的问题')}</h3><p class="sub" style="margin:6px 0 0">${T('When a teammate is unsure, the question appears here with the default they are using meanwhile.', '团队成员拿不准时，问题会出现在这里，并写明他们暂时采用的默认做法。')}</p></div>`;
  const chip = open.length ? `<span class="chip warn">${T(`${open.length} open`, `${open.length} 个待回答`)}</span>` : '';
  const list = done.length
    ? `<details class="tbl" style="margin-top:20px"><summary>${T(`Answered (${done.length})`, `已回答（${done.length}）`)}</summary><div class="card" style="padding:8px 24px;margin-top:12px"><ul class="hist">${done.map(answered).join('')}</ul></div></details>`
    : '';
  return `<section id="questions"><div class="sec-h" style="margin-top:64px"><h2 class="title">${T('Questions from the team', '团队的提问')}</h2>${chip}</div>${body}${list}</section>`;
}

/** Overview strip: count of open questions and the first three (blocking first). Empty when nothing is open. */
export function questionsBanner(site: Site): string {
  const open = openQuestions(site);
  if (!open.length) return '';
  const top = open.slice(0, 3).map((q) => `<a href="decisions/#${q.id}" style="color:inherit;text-decoration:underline;text-underline-offset:3px">${q.blocking ? T('Blocking: ', '阻塞：') : ''}${esc(q.text)}</a>`).join(' · ');
  return `<div class="wrap"><aside class="pend"><span class="dot" aria-hidden="true"></span><div class="pend-t"><b>${T(`${open.length} question${open.length === 1 ? '' : 's'} from the team`, `团队有 ${open.length} 个问题`)}</b> · <span>${top}</span></div><a class="btn" href="decisions/#questions">${t('action.review')}</a></aside></div>`;
}
