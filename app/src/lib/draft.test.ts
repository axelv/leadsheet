import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isDirty, suggestName, toEditor, toFile } from './draft.ts';

test('a file with Windows line ends is not dirty until edited, and keeps them when saved', () => {
  const base = '# Song\r\n\r\nG   D\r\n';
  const text = toEditor(base);
  assert.equal(text, '# Song\n\nG   D\n');
  assert.equal(isDirty({ id: 'a', base, text }), false);
  assert.equal(isDirty({ id: 'a', base, text: `${text}C` }), true);
  assert.equal(toFile(`${text}C\n`, base), '# Song\r\n\r\nG   D\r\nC\r\n');
});

test('a file with plain line ends is written as typed', () => {
  assert.equal(toFile('a\nb\n', 'a\n'), 'a\nb\n');
});

test('a new file is named after the title', () => {
  assert.equal(suggestName('# Là-bas: été!\n\ntext'), 'la-bas-ete.md');
  assert.equal(suggestName('no title'), 'song.md');
});
