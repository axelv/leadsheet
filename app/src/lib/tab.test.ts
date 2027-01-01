import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseTab, renderTab } from './tab.ts';

const BASS = `    A2  A1  C1  A1
G|--2--------------|
D|-----------------|
A|------0-------0--|
E|-----------------|
B|----------1------|`;

const texts = (marks: { text: string }[]) => marks.map((m) => m.text);

test('a five-string bass tab: strings by label, frets by column, names read as notes', () => {
  const rows = parseTab(BASS)!;
  assert.equal(rows.length, 1);
  const [row] = rows;
  assert.deepEqual(row.strings.map((s) => s.label), ['G', 'D', 'A', 'E', 'B']);
  assert.deepEqual(row.strings[0].marks, [{ col: 4, text: '2' }]);
  assert.deepEqual(row.strings[2].marks, [{ col: 8, text: '0' }, { col: 16, text: '0' }]);
  assert.deepEqual(row.strings[0].bars, [1, 19]);
  assert.equal(row.above[0].kind, 'notes');
  const html = renderTab(BASS);
  assert.doesNotMatch(html, /data-chord/);
  assert.match(html, />C1<\/text>/);
});

test('names that could be chords are notes only when they match the frets below', () => {
  assert.equal(parseTab('   C6\nE|-8--|')![0].above[0].kind, 'notes');
  assert.equal(parseTab('   C6\nE|-3--|')![0].above[0].kind, 'text');
  assert.match(renderTab('   C6\nE|-3--|'), /data-chord="C6"/);
});

test('chords over a tab stay clickable and keep their written name', () => {
  const html = renderTab('   Am7  D/F#\nE|-5----2--|', true);
  assert.match(html, /data-chord="Am7"[^>]*>Am<tspan[^>]*>7</);
  assert.match(html, /data-chord="D\/F#"[^>]*>D<tspan>\/F♯</);
  assert.match(html, /tabnote/);
});

test('techniques, muted strings, two-digit frets and repeats', () => {
  const [row] = parseTab('e|:-5h7-x-12~--:|\nB|-----------0-|')!;
  assert.deepEqual(texts(row.strings[0].marks), [':', '5', 'h', '7', 'x', '12', '~', ':']);
});

test('blank lines split rows; lines after the strings stay below them', () => {
  const rows = parseTab('Riff\nG|-2-|\nD|---|\n  let ring\n\nG|-4-|\nD|---|')!;
  assert.equal(rows.length, 2);
  assert.deepEqual(texts(rows[0].above[0].marks), ['Riff']);
  assert.deepEqual(texts(rows[0].below[0].marks), ['let ring']);
  assert.deepEqual(rows[1].strings.map((s) => s.label), ['G', 'D']);
});

test('without strings the block stays text, and markup in it is escaped', () => {
  assert.equal(renderTab('no <b>tab</b>'), '<pre class="tab">no &lt;b&gt;tab&lt;/b&gt;</pre>');
  assert.doesNotMatch(renderTab('<i>x</i>\nG|-<b>-|'), /<[ib]>/);
});
