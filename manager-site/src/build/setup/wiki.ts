import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { wikiPages } from './markdown.ts';

/** bun src/build/setup/wiki.ts: writes the generated pages (the setup guides and Installation) into wiki/(the pages scripts/sync_wiki.sh carries to the GitHub wiki). */
const WIKI_DIR = join(import.meta.dir, '..', '..', '..', '..', 'wiki');

const pages = wikiPages();
for (const [name, text] of pages) writeFileSync(join(WIKI_DIR, `${name}.md`), text);
console.log(`wrote ${pages.size} wiki pages into wiki/`);
