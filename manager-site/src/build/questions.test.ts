import { expect, test } from 'bun:test';
import { resolve } from 'node:path';
import { answerQuestionUrl } from '../shared/issue.ts';
import { loadQuestions, parseQuestions } from './questions.ts';

const OPEN = `## Q-R-102-designer-1: Illustration?

**Context:** Some context.

**Options:**
- A
- B

**Default in use:** A.

**Status:** open
`;

test('fixtures: open blocking question and answered question', () => {
  const qs = loadQuestions(resolve(import.meta.dir, 'fixtures/questions'));
  expect(qs.map((q) => q.id)).toEqual(['Q-R-102-designer-1', 'Q-R-103-backend-1']);
  const [a, b] = qs;
  expect(a).toMatchObject({ req: 'R-102', role: 'designer', state: 'open', blocking: true, options: ['Text only', 'Small checkmark icon', 'Full illustration'] });
  expect(b).toMatchObject({ req: 'R-103', role: 'backend', state: 'answered', answeredOn: '2026-12-09', answer: 'Keep 7 days, make it configurable later.', blocking: false });
  expect(b?.options).toEqual(['7 days', '30 days']);
});

test('missing folder is an empty list', () => {
  expect(loadQuestions('/nonexistent/questions')).toEqual([]);
});

test('a separate Blocking marker counts', () => {
  const [q] = parseQuestions(`${OPEN}\n**Blocking**\n`, 'f.md');
  expect(q?.blocking).toBe(true);
});

test('malformed questions fail with a clear message', () => {
  expect(() => parseQuestions(OPEN.replace('## Q-R-102-designer-1', '## Q-102'), 'f.md')).toThrow(/malformed question heading/);
  expect(() => parseQuestions(OPEN.replace(/\*\*Status:\*\* open\n/, ''), 'f.md')).toThrow(/Q-R-102-designer-1.*Status/);
  expect(() => parseQuestions(OPEN.replace('**Default in use:** A.\n', ''), 'f.md')).toThrow(/Default in use/);
  expect(() => parseQuestions(OPEN.replace('open', 'answered'), 'f.md')).toThrow(/needs a date/);
  expect(() => parseQuestions(OPEN + OPEN, 'f.md')).toThrow(/duplicate question id/);
});

test('answer link: prefix, id and text only, short', () => {
  const url = new URL(answerQuestionUrl('Q-R-102-designer-1', 'Illustration?'));
  expect(url.pathname).toBe('/cia1099/cloud_home/issues/new');
  expect(url.searchParams.get('title')).toBe('[ANSWER Q-R-102-designer-1] Illustration?');
  expect(url.searchParams.get('body')).toContain('Q-R-102-designer-1');
  expect(answerQuestionUrl('Q-R-102-designer-1', 'x'.repeat(500)).length).toBeLessThan(1000);
});
