import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseOpenRequest } from './openRequest.ts';

const q = (state: unknown) => `?state=${encodeURIComponent(JSON.stringify(state))}`;
const DOC = '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789';
const MD = '0B_md-file-id-123456';

test('Drive "Open with" on a Google Doc sends exportIds', () => {
  assert.deepEqual(parseOpenRequest(q({ exportIds: [DOC], action: 'open', userId: '1234567890' })), {
    fileIds: [DOC],
    userId: '1234567890',
  });
});

test('Drive "Open with" on a .md file sends ids', () => {
  assert.deepEqual(parseOpenRequest(q({ ids: [MD], action: 'open', userId: 'u' })), { fileIds: [MD], userId: 'u' });
});

test('a direct link uses ?doc=', () => {
  assert.deepEqual(parseOpenRequest(`?doc=${DOC}&doc=${MD}`), { fileIds: [DOC, MD] });
});

test('other actions, junk and nothing at all open nothing', () => {
  assert.equal(parseOpenRequest(q({ folderId: 'x', action: 'create', userId: 'u' })), null);
  assert.equal(parseOpenRequest('?state=not-json'), null);
  assert.equal(parseOpenRequest(q({ ids: ['../../etc', 42], action: 'open' })), null);
  assert.equal(parseOpenRequest(''), null);
});
