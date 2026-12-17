// Run with `pnpm test` (Node's own test runner; Node strips the types).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { docToMarkdown, docToSongs, type GoogleDoc, type StructuralElement } from './docToMarkdown.ts';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('the demo song as a Doc converts to demo.md', () => {
  const doc = JSON.parse(read('./__fixtures__/demo-doc.json')) as GoogleDoc;
  const songs = docToSongs(doc);
  assert.equal(songs.length, 1);
  assert.equal(songs[0].title, 'Demo Song');
  assert.equal(songs[0].tabId, 't.0');
  assert.equal(songs[0].markdown, read('../songs/demo.md'));
});

const run = (content: string, style: Record<string, unknown> = {}) => ({ textRun: { content, textStyle: style } });
const mono = { weightedFontFamily: { fontFamily: 'Roboto Mono' } };
const p = (namedStyleType: string, ...elements: ReturnType<typeof run>[]): StructuralElement => ({
  paragraph: { elements, paragraphStyle: { namedStyleType } },
});

test('a Doc with one tab per song gives one song per tab, titled by the tab', () => {
  const tab = (tabId: string, title: string, content: StructuralElement[]) => ({
    tabProperties: { tabId, title },
    documentTab: { body: { content } },
  });
  const songs = docToSongs({
    title: 'Band songs',
    tabs: [
      tab('t.a', 'First', [p('HEADING_2', run('Verse\n')), p('NORMAL_TEXT', run('A    E\n', mono))]),
      { ...tab('t.b', 'Second', [p('NORMAL_TEXT', run('Just words\n'))]), childTabs: [tab('t.c', 'Third', [p('NORMAL_TEXT', run('More\n'))])] },
      tab('t.d', 'Empty', [p('NORMAL_TEXT', run('\n'))]),
    ],
  });
  assert.deepEqual(
    songs.map((s) => [s.tabId, s.title]),
    [['t.a', 'First'], ['t.b', 'Second'], ['t.c', 'Third']],
  );
  assert.equal(songs[0].markdown, '# First\n\n## Verse\n\n```text\nA    E\n```\n');
});

test('a Doc with a title heading keeps it; TITLE style counts as heading 1', () => {
  const md = docToMarkdown({ content: [p('TITLE', run('My Song\n')), p('HEADING_2', run('Intro\n'))] }, 'Doc name');
  assert.equal(md, '# My Song\n\n## Intro\n');
});

test('bold runs, soft line breaks and markdown characters', () => {
  const md = docToMarkdown({
    content: [p('NORMAL_TEXT', run('Play '), run('softly ', { bold: true }), run('then *loud*\u000bnext line\n'))],
  });
  assert.equal(md, 'Play **softly** then \\*loud\\*\\\nnext line\n');
});

test('chord blocks keep their spaces, including blank lines between monospace lines', () => {
  const md = docToMarkdown({
    content: [
      p('NORMAL_TEXT', run('G    C  \n', mono)),
      p('NORMAL_TEXT', run('\n', mono)),
      p('NORMAL_TEXT', run('  D\u000bline two\n', mono)),
      p('NORMAL_TEXT', run('\n')),
      p('NORMAL_TEXT', run('Em\n', mono)),
    ],
  });
  assert.equal(md, '```text\nG    C\n\n  D\nline two\n```\n\n```text\nEm\n```\n');
});

test('a table headed chord | piano makes a piano block', () => {
  const cell = (t: string) => ({ content: [p('NORMAL_TEXT', run(`${t}\n`))] });
  const table = (rows: string[][]): StructuralElement => ({ table: { tableRows: rows.map((r) => ({ tableCells: r.map(cell) })) } });
  const md = docToMarkdown({
    content: [table([['Chord', 'Piano'], ['Am7', 'top E5'], ['', ''], ['Cmaj7', 'E3 G3 B3 C4']])],
  });
  assert.equal(md, ['```piano', 'Am7      top E5', 'Cmaj7    E3 G3 B3 C4', '```', ''].join('\n'));
});

test('only a header of chord | E A D G B e makes a guitar block; other tables stay tables', () => {
  const cell = (t: string) => ({ content: [p('NORMAL_TEXT', run(`${t}\n`))] });
  const table = (rows: string[][]): StructuralElement => ({ table: { tableRows: rows.map((r) => ({ tableCells: r.map(cell) })) } });
  const md = docToMarkdown({
    content: [
      table([['chord', 'E', 'A', 'D', 'G', 'B', 'e'], ['F#m7b5', '2', '', '2', '2', '1', 'X'], ['G', '3', '2', '0', '0', '10', '3']]),
      table([['Who', 'Part'], ['Ann', 'Vocals']]),
    ],
  });
  assert.equal(
    md,
    [
      '```guitar',
      '         E  A  D  G  B  e',
      'F#m7b5   2  x  2  2  1  x',
      'G        3  2  0  0  10 3',
      '```',
      '',
      '| Who | Part |',
      '| --- | --- |',
      '| Ann | Vocals |',
      '',
    ].join('\n'),
  );
});
