// Run with `pnpm test` (Node's own test runner; Node strips the types).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderSheet } from './chords.ts';
import { standardShape } from './guitar.ts';

const frets = (s: string) => [...s].map((c) => (c === 'x' ? null : +c));

test('plain chords get the usual open shape', () => {
  assert.deepEqual(standardShape('A'), frets('x02220'));
  assert.deepEqual(standardShape('Em'), frets('022000'));
  assert.deepEqual(standardShape('Cmaj7'), frets('x32000'));
  assert.deepEqual(standardShape('CMaj7'), frets('x32000'));
  assert.deepEqual(standardShape('Dsus'), frets('xx0233'));
});

test('other plain chords get a barre shape, as low on the neck as it goes', () => {
  assert.deepEqual(standardShape('Bb'), [null, 1, 3, 3, 3, 1]); // A shape, 1st fret
  assert.deepEqual(standardShape('F#m'), [2, 4, 4, 2, 2, 2]); // E shape, 2nd fret
  assert.deepEqual(standardShape('C#m7'), [null, 4, 6, 4, 5, 4]); // A shape, 4th fret
});

test('chords with extensions or a slash bass get no standard shape', () => {
  for (const c of ['Am9', 'G6/11', 'Asus13', 'D/F#', 'Cadd9']) assert.equal(standardShape(c), null, c);
});

test('chord names over a tab are typeset and clickable; the tab stays as written', () => {
  const html = renderSheet('Am9\nE|--5-----0 – 3 – 5');
  assert.match(html, /^<pre class="tab"><span class="ch" data-chord="Am9">Am<sup>9<\/sup><\/span>\nE\|--5-----0 – 3 – 5<\/pre>$/);
});
