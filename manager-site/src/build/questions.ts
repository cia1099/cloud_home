import { existsSync, readdirSync } from 'node:fs';
import { readText, repoPath } from './util.ts';

export interface Question {
  /** Q-R-102-designer-1 */
  id: string;
  /** R-102 */
  req: string;
  /** designer, frontend, ... (who asked) */
  role: string;
  text: string;
  context: string;
  options: string[];
  defaultInUse: string;
  blocking: boolean;
  state: 'open' | 'answered';
  answeredOn?: string;
  answer?: string;
}

const HEAD = /^## (Q-R-?(\d+)-([a-z][a-z-]*)-\d+):\s*(.*)$/;
const FIELD = /^\s*(?:[-*]\s+)?\*\*(Context|Options|Default in use|Blocking|Status)(?::\*\*|\*\*:?|:\s*([^*]*)\*\*)\s*(.*)$/i;

/**
 * One question file, plan/questions/<R-id>-<role>.md:
 *   ## Q-R-102-designer-1: short question
 *   **Context:** ...   **Options:** (2-4 bullets)   **Default in use:** ... (say "blocking" if work waits)
 *   **Blocking** (optional marker)   **Status:** open | answered 2026-12-10, then the owner's answer on the following lines
 * Fenced code blocks are ignored. Throws a message naming the file and question on anything malformed.
 */
export function parseQuestions(text: string, file: string): Question[] {
  const out: Question[] = [];
  let fenced = false;
  let cur: { head: RegExpExecArray; fields: Record<string, string[]> } | null = null;
  let field = '';
  const flush = (): void => {
    if (!cur) return;
    const { head, fields } = cur;
    const id = head[1] ?? '';
    const where = `${file}: ${id}`;
    const get = (k: string): string => (fields[k] ?? []).join('\n').trim();
    const q = head[4]?.trim() ?? '';
    if (!q) throw new Error(`${where}: missing question text after the id`);
    const def = get('default in use');
    if (!def) throw new Error(`${where}: missing "**Default in use:**"`);
    const statusLines = fields.status;
    const status = (statusLines?.[0] ?? '').trim();
    const m = /^(open|answered)\b\s*(\d{4}-\d{2}-\d{2})?/i.exec(status);
    if (!m) throw new Error(`${where}: missing or invalid "**Status:** open" or "**Status:** answered <date>"`);
    const state = (m[1] ?? '').toLowerCase() as Question['state'];
    if (state === 'answered' && !m[2]) throw new Error(`${where}: "Status: answered" needs a date (YYYY-MM-DD)`);
    const answer = [status.slice(m[0].length).replace(/^[\s:—-]+/, ''), ...(statusLines?.slice(1) ?? [])].join('\n').trim();
    const options = (fields.options ?? [])
      .map((l) => l.replace(/^\s*(?:[-*]|\d+[.)])\s+/, '').trim())
      .filter(Boolean);
    out.push({
      id,
      req: `R-${head[2] ?? ''}`,
      role: head[3] ?? '',
      text: q,
      context: get('context'),
      options,
      defaultInUse: def,
      blocking: 'blocking' in fields || /\bblocking\b/i.test(def),
      state,
      answeredOn: m[2],
      answer: state === 'answered' && answer ? answer : undefined,
    });
    cur = null;
  };
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd();
    if (line.startsWith('```')) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    if (line.startsWith('## ')) {
      flush();
      const h = HEAD.exec(line);
      if (!h) throw new Error(`${file}: malformed question heading "${line}" (expected "## Q-R123-role-1: question")`);
      if (out.some((o) => o.id === h[1])) throw new Error(`${file}: duplicate question id ${h[1]}`);
      cur = { head: h, fields: {} };
      field = '';
      continue;
    }
    if (!cur) continue;
    const f = FIELD.exec(line);
    if (f) {
      field = (f[1] ?? '').toLowerCase();
      if (field in cur.fields) throw new Error(`${file}: ${cur.head[1]}: "${f[1]}" appears twice`);
      const first = `${f[2] ?? ''}${f[3] ?? ''}`.trim();
      cur.fields[field] = first ? [first] : [];
    } else if (field) cur.fields[field]?.push(line);
  }
  flush();
  return out;
}

/** Every plan/questions/<R-id>-<role>.md (other files, like the backlog note, are ignored; a missing or empty folder is fine). Duplicate ids across files fail the build. */
export function loadQuestions(dir = repoPath('plan/questions')): Question[] {
  if (!existsSync(dir)) return [];
  const all: Question[] = [];
  for (const f of readdirSync(dir).filter((n) => /^R-?\d+-[a-z-]+\.md$/.test(n)).sort()) {
    for (const q of parseQuestions(readText(`${dir}/${f}`) ?? '', `plan/questions/${f}`)) {
      if (all.some((o) => o.id === q.id)) throw new Error(`plan/questions/${f}: duplicate question id ${q.id}`);
      all.push(q);
    }
  }
  return all;
}
