// Run with `pnpm test` (Node's own test runner; Node strips the types).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chordNotes, parseNote, parsePianoBlock, voiceChord, voiceSong } from './piano.ts';

test('notes are named with their octave, C4 being middle C', () => {
  assert.equal(parseNote('C4'), 60);
  assert.equal(parseNote('Bb3'), 58);
  assert.equal(parseNote('F#5'), 78);
  assert.equal(parseNote('Cb4'), 59);
  assert.equal(parseNote('C'), null);
  assert.equal(parseNote('top'), null);
});

test('a piano block gives top notes or whole voicings; other lines are ignored', () => {
  const specs = parsePianoBlock(['Top notes, as written:', 'Am7      top E5', 'Dsus4:   top: D5', 'Cmaj7    C4 E3 G3 B3', 'G'].join('\n'));
  assert.deepEqual(specs, [
    { name: 'Am7', top: 76 },
    { name: 'Dsus4', top: 74 },
    { name: 'Cmaj7', notes: [52, 55, 59, 60] },
  ]);
});

test('a chord with a top note: bass low, the other chord tones close under it', () => {
  const am7 = voiceChord('Am7', 76)!;
  assert.equal(am7.bass, 45); // A2
  assert.deepEqual(am7.notes, [67, 72, 76]); // G4 C5 E5: the root stays in the bass
  assert.deepEqual(am7.names, ['A', 'G', 'C', 'E']);
  // the slash note is the bass, and the right hand leaves it out
  const c = voiceChord('C/E', 72)!;
  assert.equal(c.bass, 40); // E2
  assert.deepEqual(c.notes, [67, 72]);
});

test('the right hand plays four notes at most, top included: the fifth, the 11 and the 9 go first', () => {
  // C13: C E G B♭ D F A; C in the bass, the fifth and the 11 left out
  assert.deepEqual(voiceChord('C13', null)!.names, ['C', 'A♯', 'D', 'E', 'A']);
  // Am9 under E (its fifth): no A in the right hand, four notes
  assert.deepEqual(voiceChord('Am9', 64)!.notes, [55, 59, 60, 64]); // G3 B3 C4 E4
  // Cmaj13(#11) under E: F♯ A B E, the 9 and the fifth left out
  assert.deepEqual(voiceChord('Cmaj13(#11)', 64)!.names, ['C', 'F♯', 'A', 'B', 'E']);
  for (const s of ['C13', 'Cmaj13(#11)', 'Asus13', 'G6/11', 'Am11'])
    assert.ok(voiceChord(s, 64)!.notes.length <= 4, s);
});

test('a top note written in the block stays, even when it is the bass note', () => {
  assert.deepEqual(voiceChord('E7', 64)!.names, ['E', 'G♯', 'B', 'D', 'E']);
});

test('without top notes, each top note stays as near the last one as it can', () => {
  const v = voiceSong(
    ['G', 'D', 'Em', 'C'].map((c) => ({ key: c, concert: c })),
    0,
  );
  const tops = [...v.values()].map((c) => c!.notes.at(-1));
  assert.deepEqual(tops, [71, 69, 67, 67]); // B4, A4, G4, G4: the lead moves by steps
  for (const t of tops) assert.ok(t! >= 62 && t! <= 74);
});

test('a top note from the block moves with the capo, and the next chord follows it', () => {
  // capo 2: written G sounds A; "G top D5" sounds with E5 on top
  const v = voiceSong(
    [
      { key: 'G', concert: 'A', spec: { name: 'G', top: 74 } },
      { key: 'C', concert: 'D' },
    ],
    2,
  );
  assert.equal(v.get('G')!.notes.at(-1), 76);
  assert.equal(v.get('C')!.notes.at(-1), 69); // D chord: A4 (D is in the bass, F♯5 is out of range)
});

test('unknown chords give null, unless the block spells out their notes', () => {
  const v = voiceSong(
    [
      { key: 'Hx', concert: 'Hx' },
      { key: 'Q', concert: 'Q', spec: { name: 'Q', notes: [60, 64] } },
    ],
    0,
  );
  assert.equal(v.get('Hx'), null);
  assert.deepEqual(v.get('Q')!.notes, [60, 64]);
  assert.equal(v.get('Q')!.bass, null);
});

test('chordNotes still spells root position from C3', () => {
  assert.deepEqual(chordNotes('Am7/C')!.notes, [57, 60, 64, 67]);
  assert.equal(chordNotes('Am7/C')!.bass, 48);
});
