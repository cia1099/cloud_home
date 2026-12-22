import { expect, test } from 'bun:test';
import { FORBIDDEN } from './util.ts';

test('chat token key names may be published, a real value assigned to one may not', () => {
  for (const ok of ['CHAT_BOT_TOKEN', 'CHAT_TELEGRAM_BOT_TOKEN', 'CHAT_LINE_CHANNEL_ACCESS_TOKEN', 'CHAT_TELEGRAM_BOT_TOKEN=', 'CHAT_TELEGRAM_BOT_TOKEN=<paste-your-token-here>'])
    expect(FORBIDDEN.test(ok), ok).toBe(false);
  for (const bad of ['CHAT_TELEGRAM_BOT_TOKEN=abcdefghij', 'CHAT_LINE_CHANNEL_ACCESS_TOKEN=Zx81kQpLmN0aa', 'CHAT_BOT_TOKEN=secretvalue'])
    expect(FORBIDDEN.test(bad), bad).toBe(true);
});
