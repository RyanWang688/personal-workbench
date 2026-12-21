import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DRIVE_SCOPE,
  DEFAULT_HINT_EMAIL,
  escapeDriveQueryValue,
  normalizeClientId,
  parseAboutResponse,
  buildMultipartBody,
} from '../gdrive.js';

test('gdrive constants use minimal drive.file scope and target account hint', () => {
  assert.equal(DRIVE_SCOPE, 'https://www.googleapis.com/auth/drive.file');
  assert.equal(DEFAULT_HINT_EMAIL, 'wangyue9476@gmail.com');
});

test('escapeDriveQueryValue escapes backslashes and single quotes for Drive q syntax', () => {
  assert.equal(escapeDriveQueryValue("Ryan's \\Folder\\"), "Ryan\\'s \\\\Folder\\\\");
  assert.equal(escapeDriveQueryValue('方寸工作台'), '方寸工作台');
});

test('normalizeClientId trims whitespace safely', () => {
  assert.equal(normalizeClientId('  123-abc.apps.googleusercontent.com \n'), '123-abc.apps.googleusercontent.com');
  assert.equal(normalizeClientId(null), '');
});

test('parseAboutResponse extracts email and numeric storage quota', () => {
  const parsed = parseAboutResponse({
    user: { emailAddress: 'wangyue9476@gmail.com', displayName: 'Yue' },
    storageQuota: { usage: '1048576', limit: '16106127360' },
  });
  assert.deepEqual(parsed, {
    email: 'wangyue9476@gmail.com',
    displayName: 'Yue',
    usageBytes: 1048576,
    limitBytes: 16106127360,
  });
});

test('buildMultipartBody formats valid multipart/related payload with metadata and media', async () => {
  const { contentType, blob } = buildMultipartBody({
    metadata: { name: 'fangcun-state.json', mimeType: 'application/json' },
    content: JSON.stringify({ ok: true }),
    boundary: 'test_b',
  });
  assert.equal(contentType, 'multipart/related; boundary=test_b');
  const txt = await blob.text();
  assert.ok(txt.includes('--test_b\r\n'));
  assert.ok(txt.includes('"name":"fangcun-state.json"'));
  assert.ok(txt.includes('{"ok":true}'));
  assert.ok(txt.endsWith('--test_b--'));
});
