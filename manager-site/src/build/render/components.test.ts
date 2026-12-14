import { expect, test } from 'bun:test';
import { copybox, dataTable, parseCopybox, parseTable } from './components.ts';

const b = (en: string, zh = en) => ({ en, zh });

test('table: every row must have as many cells as there are columns', () => {
  const ok = parseTable({ columns: [b('A'), b('B')], rows: [[b('1'), b('2')]] }, 'w');
  expect(ok.firstColHeader).toBe(true);
  expect(() => parseTable({ columns: [b('A'), b('B')], rows: [[b('1'), b('2')], [b('3')]] }, 'w')).toThrow('w.rows[1]: has 1 cells but there are 2 columns');
  expect(() => parseTable({ columns: [], rows: [] }, 'w')).toThrow('columns must not be empty');
  expect(() => parseTable({ columns: [b('A')], rows: [['plain']] }, 'w')).toThrow('w.rows[0][0]');
  expect(() => parseTable({ columns: [b('A')], rows: [], first_col_header: 'yes' }, 'w')).toThrow('first_col_header');
});

test('table: real table, both languages, markup limited, first column optional header', () => {
  const html = dataTable(parseTable({ columns: [b('Name'), b('Note')], rows: [[b('a <x>'), b('`code` and **bold**', '代码')]] }, 'w'));
  expect(html).toContain('<table>');
  expect(html).toContain('<th scope="row"><span lang="en">a &lt;x&gt;</span>');
  expect(html).toContain('<b>bold</b>');
  expect(html).toContain('lang="zh-Hans"');
  const plain = dataTable(parseTable({ columns: [b('Name')], rows: [[b('a')]], first_col_header: false }, 'w'));
  expect(plain).not.toContain('scope="row"');
});

test('copybox: validates items and escapes the plain text', () => {
  expect(() => parseCopybox({ items: [] }, 'w')).toThrow('must not be empty');
  expect(() => parseCopybox({ items: [{ text: 5 }] }, 'w')).toThrow('expected a string');
  expect(() => parseCopybox({ items: [{ label: 'x', text: 'y' }] }, 'w')).toThrow('"en"');
  const html = copybox(parseCopybox({ items: [{ label: b('Reply', '回复'), text: 'a <b>&"x"\nline 2' }] }, 'w'));
  expect(html).toContain('a &lt;b&gt;&amp;&quot;x&quot;\nline 2');
  expect(html).toContain('data-copy');
  expect(html).toContain('Copied');
});
