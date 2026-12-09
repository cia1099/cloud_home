const ISSUE_URL = 'https://github.com/cia1099/cloud_home/issues/new';
export const COMMIT_URL = 'https://github.com/cia1099/cloud_home/commit/';

const clip = (s: string): string => (s.length > 80 ? `${s.slice(0, 79)}…` : s);

/** Pre-filled GitHub issue. Title prefixes are parsed by the manager, so they are never localized. */
function issue(title: string, body: string): string {
  return `${ISSUE_URL}?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
}

export const askUrl = (page: string): string =>
  issue('[Q] ', `**Question**\n\n\n\n---\nAbout page: ${page}`);

export const newRequirementUrl = (): string =>
  issue(
    '[ADD] ',
    '**New requirement**\n\nWhat do you want?\n\n\nPriority (P0 must / P1 should / P2 nice): P1\n\nHow will we know it works?\n\n',
  );

export const changeRequirementUrl = (id: string, title: string): string =>
  issue(`[CHG ${id}] ${clip(title)}`, `**Change request for ${id}: ${clip(title)}**\n\nWhat should change?\n\n\n`);

export const removeRequirementUrl = (id: string, title: string): string =>
  issue(`[DEL ${id}] ${clip(title)}`, `**Remove ${id}: ${clip(title)}**\n\nReason (optional):\n\n`);

export const acceptRequirementUrl = (id: string, title: string): string =>
  issue(`[OK ${id}] ${clip(title)}`, `**Accept ${id}: ${clip(title)}**\n\nNote (optional):\n`);

/** `answer` is `approve` or `deny`. */
export const decisionUrl = (id: string, title: string, answer: 'approve' | 'deny'): string =>
  issue(`[DECISION ${id}] ${answer}`, `**Decision ${id}: ${clip(title)}** — ${answer}\n\nNote (optional):\n`);

export const answerQuestionUrl = (id: string, question: string): string =>
  issue(`[ANSWER ${id}] ${clip(question)}`, `**Answer to ${id}: ${clip(question)}**\n\nYour answer:\n\n`);
