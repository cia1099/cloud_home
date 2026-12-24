import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GUIDES } from './guides/index.ts';
import { html, markdown } from './inline.ts';
import { wikiPages } from './markdown.ts';
import { setupIndex, setupPage } from './render.ts';
import type { Bi2, Block, Guide } from './types.ts';

const WIKI_DIR = join(import.meta.dir, '..', '..', '..', '..', 'wiki');

/** Every Bi2 of a guide, in reading order. */
function texts(g: Guide): Bi2[] {
  const out: Bi2[] = [g.title, g.lede, g.blurb];
  if (g.status) out.push(g.status.title, g.status.text);
  if (g.shortcut) out.push(g.shortcut.label);
  const blocks = (list: Block[]): void => {
    for (const b of list) {
      if ('code' in b) continue;
      if ('copy' in b) {
        for (const c of b.copy) if (c.label) out.push(c.label);
        continue;
      }
      if ('list' in b) out.push(...b.list);
      else out.push(b);
    }
  };
  for (const s of g.sections) {
    out.push(s.title);
    blocks(s.blocks ?? []);
    for (const st of s.steps ?? []) {
      out.push(st.title);
      blocks(st.body);
    }
    for (const [q, a, more] of s.faq ?? []) {
      out.push(q, a);
      blocks(more ?? []);
    }
  }
  return out;
}

describe('setup guides', () => {
  test('slugs and wiki names are unique', () => {
    expect(new Set(GUIDES.map((g) => g.slug)).size).toBe(GUIDES.length);
    expect(new Set(GUIDES.map((g) => g.wiki)).size).toBe(GUIDES.length);
  });

  test('every text exists in English and Chinese, with the same links', () => {
    const marks = (s: string): string => (s.match(/\]\([^)]+\)/g) ?? []).join('|');
    for (const g of GUIDES)
      for (const [en, zh] of texts(g)) {
        expect(en.trim().length, `${g.slug}: empty English text`).toBeGreaterThan(0);
        expect(zh.trim().length, `${g.slug}: empty Chinese text for "${en.slice(0, 40)}"`).toBeGreaterThan(0);
        expect(marks(zh), `${g.slug}: links differ in "${en.slice(0, 40)}"`).toBe(marks(en));
      }
  });

  test('every setup: link names a guide, every shortcut names a step', () => {
    const slugs = new Set(GUIDES.map((g) => g.slug));
    for (const g of GUIDES) {
      for (const [en, zh] of texts(g)) for (const m of `${en} ${zh}`.matchAll(/\]\(setup:([^)]+)\)/g)) expect(slugs.has(m[1] ?? ''), `${g.slug} links to unknown guide ${m[1]}`).toBe(true);
      if (g.shortcut) expect(g.sections.flatMap((s) => s.steps ?? []).some((s) => s.id === g.shortcut?.step)).toBe(true);
    }
  });

  test('the page of every guide renders and the Telegram pairing step has its anchor', () => {
    for (const g of GUIDES) expect(setupPage(g).main).toContain('<h1');
    const telegram = GUIDES.find((g) => g.slug === 'telegram');
    expect(telegram && setupPage(telegram).main).toContain('id="pair"');
    expect(setupIndex().main).toContain('telegram/#pair');
  });

  test('secret setting names reach the page only as entities', () => {
    const telegram = GUIDES.find((g) => g.slug === 'telegram');
    const html = telegram ? setupPage(telegram).main : '';
    expect(html).not.toContain('CHAT_TELEGRAM_BOT_TOKEN');
    expect(html).toContain('CHAT&#95;TELEGRAM&#95;BOT&#95;TOKEN');
  });

  test('chat keys: every app has its own, CHAT_PROVIDER is gone, and the Breaking rename is on Installation, Telegram and LINE', () => {
    const text = (slug: string): string => JSON.stringify(GUIDES.find((x) => x.slug === slug) ?? {});
    for (const slug of ['telegram', 'line']) {
      const t = text(slug);
      expect(t, slug).not.toMatch(/"CHAT_PROVIDER=|one chat app|一台设备只用一个/);
      expect(t, slug).toContain('s/^CHAT_BOT_TOKEN=/');
    }
    expect(text('telegram')).toContain('CHAT_TELEGRAM_BOT_TOKEN=<paste-your-token-here>');
    expect(text('line')).toContain('CHAT_LINE_CHANNEL_ACCESS_TOKEN=<paste-your-channel-access-token-here>');
    expect(text('line')).toContain('CHAT_LINE_RELAY_KEY=<your-box-key>');
    expect(text('install')).toContain('/^CHAT_PROVIDER=/d');
  });

  test('wiki links in the generated pages point at pages that exist', () => {
    const generated = wikiPages();
    for (const [name, text] of generated)
      for (const m of text.matchAll(/\]\(([A-Za-z0-9-]+)\)/g)) {
        const page = m[1] ?? '';
        expect(generated.has(page) || existsSync(join(WIKI_DIR, `${page}.md`)), `${name} links to missing wiki page ${page}`).toBe(true);
      }
  });

  test('inline links become wiki links and report site links in Markdown', () => {
    const name = (slug: string): string => `Setup-${slug}`;
    const anchor = (id: string): string => `a-${id}`;
    expect(markdown('see [Telegram](setup:telegram) and [Config](wiki:Configuration) and `x`', name, anchor)).toBe('see [Telegram](Setup-telegram) and [Config](Configuration) and `x`');
    expect(markdown('[A-015](id:A-015) [R-099](id:R-099)', name, anchor)).toBe('[A-015](https://report.cia1099.cloudns.ch/decisions/#A-015) [R-099](https://report.cia1099.cloudns.ch/requirements/#R-099)');
    expect(markdown('[drive](here:drive)', name, anchor)).toBe('[drive](#a-drive)');
  });

  test('bold becomes <strong> on the site, is escaped, is not parsed inside code, and stays as written in Markdown', () => {
    const cx = { root: '../../', setup: '../' };
    expect(html('open **Workers & Pages** now', cx)).toBe('open <strong>Workers &amp; Pages</strong> now');
    expect(html('`**x**` and **<b>**', cx)).toBe('<code class="mono">**x**</code> and <strong>&lt;b&gt;</strong>');
    expect(markdown('copy **Channel secret** and `**x**`', (s) => s, (s) => s)).toBe('copy **Channel secret** and `**x**`');
  });

  test('the committed wiki pages are exactly what the sources generate (run: bun run build:wiki)', () => {
    for (const [name, text] of wikiPages()) expect(readFileSync(join(WIKI_DIR, `${name}.md`), 'utf8'), `${name}.md is out of date`).toBe(text);
  });

  test('the Maps guide names every key the box really reads, and no removed log message', () => {
    const maps = GUIDES.find((g) => g.slug === 'maps');
    expect(maps?.availability).toBe('works');
    const text = maps ? texts(maps).map(([en]) => en).join('\n') : '';
    const root = join(import.meta.dir, '..', '..', '..', '..');
    const rust = readFileSync(join(root, 'src', 'maps.rs'), 'utf8');
    const keys = [...rust.matchAll(/get\("(MAPS_[A-Z_]+)"\)/g)].map((m) => m[1] ?? '');
    expect(keys.length).toBe(4);
    for (const key of keys) expect(text, key).toContain(key);
    const logs = readFileSync(join(root, 'src', 'logmsg.rs'), 'utf8');
    for (const id of ['maps.config_loaded', 'maps.config_unsafe_mode', 'maps.config_unreadable']) {
      expect(logs, id).not.toContain(`"${id}"`);
      expect(text, id).not.toContain(id);
    }
    expect(text).not.toMatch(/placeholder|to-be-fixed|coming soon|not wired/i);
  });

  test('the install guide keeps the section the backend log messages cite, on the wiki Installation page', () => {
    const root = join(import.meta.dir, '..', '..', '..', '..');
    const logs = readFileSync(join(root, 'src', 'logmsg.rs'), 'utf8');
    expect(logs).toContain("section 'Prepare the external drive': https://github.com/cia1099/cloud_home/wiki/Installation");
    const page = wikiPages().get('Installation') ?? '';
    expect(page).toContain('\n## Prepare the external drive\n');
    expect(page).toContain('\n## Troubleshooting\n');
    expect(page).toContain('(#prepare-the-external-drive)');
    expect(page).toContain('(#2-registration-mode)');
    expect(page).toContain('\n### 2. Registration mode\n');
  });

  test('every here: link of a guide names a section or step of that guide', () => {
    for (const g of GUIDES) {
      const ids = new Set(g.sections.flatMap((s) => [s.id, ...(s.steps ?? []).map((st) => st.id)]));
      for (const [en, zh] of texts(g)) for (const m of `${en} ${zh}`.matchAll(/\]\(here:([^)]+)\)/g)) expect(ids.has(m[1] ?? ''), `${g.slug} links to unknown section ${m[1]}`).toBe(true);
    }
  });

  test('the install guide holds placeholders only: no UUID, host name, user name or private domain', () => {
    const all = JSON.stringify(GUIDES.find((x) => x.slug === 'install'));
    expect(all).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    expect(all).not.toMatch(/\/home\/|\/media\/(?!cloud_home|<)|cloudns|@(?<!<user>@)/);
  });

  test('no generated wiki page carries a secret value or a local path', () => {
    for (const [name, text] of wikiPages()) {
      expect(text, name).not.toMatch(/[0-9]{8,10}:[A-Za-z0-9_-]{30,}|BEGIN ([A-Z]+ )?PRIVATE KEY|\/Users\/|eyJ[A-Za-z0-9_-]{10,}\./);
    }
  });
  test('every pairing command names its app in a JSON body and uses the box port', () => {
    const pages = wikiPages();
    for (const [name, app] of [['Setup-LINE', 'line'], ['Setup-Telegram', 'telegram']] as const) {
      const text = pages.get(name) ?? '';
      expect(text, name).toContain(`-H "Content-Type: application/json" -d '{"app":"${app}"}' http://<box-address>:8080/api/v1/admin/chat/pairing`);
    }
    for (const [name, text] of pages) expect(text, name).not.toMatch(/<box-address>\/api/);
  });
});
