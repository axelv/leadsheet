import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseTab } from './tab.ts';
import { openStrings, scoreTab, tempoIn } from './tabPlay.ts';

const BASS = `    A2  A1  C1  A1
G|--2--------------|
D|-----------------|
A|------0-------0--|
E|-----------------|
B|----------1------|`;

const tuning = (labels: string, above = '') => openStrings(parseTab((above && above + '\n') + labels.split(' ').map((l) => `${l}|--0--|`).join('\n'))![0]);

test('a five-string bass tab plays the notes named above it', () => {
  const s = scoreTab(parseTab(BASS)!, 60)!;
  assert.equal(s.instrument, 'bass');
  assert.deepEqual(s.notes.map((n) => n.pitch), [45, 33, 24, 33]); // A2 A1 C1 A1
  assert.equal(s.length, 4); // one bar of four beats at 60
  // evenly spaced, each held until the next
  const gaps = s.notes.slice(1).map((n, i) => n.at - s.notes[i].at);
  for (const [i, g] of gaps.entries()) {
    assert.ok(Math.abs(g - 16 / 17) < 1e-9);
    assert.ok(Math.abs(s.notes[i].hold - g) < 1e-9);
  }
});

test('strings get their octave from the instrument', () => {
  assert.deepEqual(tuning('e B G D A E'), [64, 59, 55, 50, 45, 40]);
  assert.deepEqual(tuning('E B G D A D'), [64, 59, 55, 50, 45, 38]);
  assert.deepEqual(tuning('Eb Bb Gb Db Ab Eb'), [63, 58, 54, 49, 44, 39]);
  assert.deepEqual(tuning('E A D G B e'), [40, 45, 50, 55, 59, 64]);
  assert.deepEqual(tuning('e B'), [64, 59]);
  assert.deepEqual(tuning('E'), [40]);
  assert.deepEqual(tuning('G D A E'), [43, 38, 33, 28]);
  assert.deepEqual(tuning('C G D A E B'), [48, 43, 38, 33, 28, 23]);
  assert.deepEqual(tuning('A E C G'), [69, 64, 60, 67]);
  // note names win
  assert.deepEqual(tuning('G D A E', '    G3'), [55, 50, 45, 40]);
});

test('unlabelled strings are told by their number; others are not played', () => {
  assert.deepEqual(openStrings(parseTab('|-0-|\n|---|\n|---|\n|---|')![0]), [43, 38, 33, 28]);
  assert.equal(scoreTab(parseTab('|-0-|\n|---|')!), null);
  assert.equal(scoreTab(parseTab('G|---|\nD|---|')!), null);
});

test('bars last the same, whatever their width; a later row follows the one before', () => {
  const s = scoreTab(parseTab('e|0-------|0-----------|\nB|--------|------------|\n\ne|0-------|\nB|--------|')!, 120)!;
  assert.equal(s.instrument, 'guitar');
  assert.deepEqual(s.notes.map((n) => n.at), [0, 2, 4]);
  assert.deepEqual(s.bars.map((b) => b.row), [0, 0, 1]);
  assert.equal(s.length, 6);
});

test('a guitar string rings until it is played again; muted and hammered notes are softer', () => {
  const s = scoreTab(parseTab('e|0---5h7-|\nB|--x-----|')!, 120)!;
  assert.deepEqual(s.notes.map((n) => n.pitch), [64, 59, 69, 71]);
  assert.equal(s.notes[0].hold, 1); // through the muted B string
  assert.ok(s.notes[1].hold < 0.1);
  assert.ok(s.notes[3].vel < s.notes[2].vel);
});

test('frets of one and two digits that end together are struck together', () => {
  const s = scoreTab(parseTab('e|--12----|\nB|---9----|')!)!;
  assert.equal(s.notes[0].at, s.notes[1].at);
});

test('tempo from the text', () => {
  assert.equal(tempoIn('Capo 2, 96 bpm'), 96);
  assert.equal(tempoIn('Tempo: 120'), 120);
  assert.equal(tempoIn('♩ = 72'), 72);
  assert.equal(tempoIn('Capo 2'), null);
});
