import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateInviteCode,
  parseJoinCodeFromSearch,
  validateFirebaseConfig,
  buildInviteUrl,
  serializeSharedItem,
  parseSharedItem,
} from '../team.js';

test('generateInviteCode produces safe URL-friendly codes of requested length', () => {
  const c1 = generateInviteCode(16);
  const c2 = generateInviteCode(16);
  assert.equal(c1.length, 16);
  assert.match(c1, /^[A-Za-z0-9]+$/);
  assert.notEqual(c1, c2);
});

test('parseJoinCodeFromSearch extracts valid join codes and rejects malformed values', () => {
  assert.equal(parseJoinCodeFromSearch('?join=AbCdEf123456'), 'AbCdEf123456');
  assert.equal(parseJoinCodeFromSearch('?foo=1&join=short'), '');
  assert.equal(parseJoinCodeFromSearch('?join=bad!code$here'), '');
  assert.equal(parseJoinCodeFromSearch(''), '');
});

test('validateFirebaseConfig requires apiKey and projectId and infers authDomain', () => {
  assert.equal(validateFirebaseConfig(null).ok, false);
  assert.equal(validateFirebaseConfig({ apiKey: 'k' }).ok, false);
  const ok = validateFirebaseConfig({ apiKey: ' abc ', projectId: ' fangcun-123 ', appId: ' 1:2:web:3 ' });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.config, {
    apiKey: 'abc',
    authDomain: 'fangcun-123.firebaseapp.com',
    projectId: 'fangcun-123',
    appId: '1:2:web:3',
  });
});

test('buildInviteUrl encodes invite code cleanly', () => {
  assert.equal(
    buildInviteUrl('Code12345678', 'https://ryanwang688.github.io', '/personal-workbench/'),
    'https://ryanwang688.github.io/personal-workbench/?join=Code12345678',
  );
});

test('serializeSharedItem and parseSharedItem round-trip nested JSON payloads safely', () => {
  const raw = serializeSharedItem({
    id: 'note-1',
    kind: 'note-doc',
    title: '项目周报',
    data: { blocks: [{ t: 'p', text: '进度 80%' }] },
    updatedBy: 'u1',
    updatedByName: '越',
  });
  assert.equal(typeof raw.data, 'string');
  const parsed = parseSharedItem(raw);
  assert.deepEqual(parsed.parsedData, { blocks: [{ t: 'p', text: '进度 80%' }] });
  assert.throws(() => serializeSharedItem({ id: 'big', kind: 'canvas', data: 'x'.repeat(500_000) }));
});
