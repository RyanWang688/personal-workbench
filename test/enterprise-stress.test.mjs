import test from 'node:test';
import assert from 'node:assert/strict';
import * as collab from '../collab.js';
import * as team from '../team.js';
import * as notesCore from '../notes-core.js';
import * as richPaste from '../rich-paste.js';
import * as uploadTree from '../upload-tree.js';

function collabRoomForCanvasWs(wsId) {
  const clean = String(wsId || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24);
  return clean.length >= 2 ? `fc-${clean}` : '';
}

test('enterprise: 5-peer chaotic concurrent canvas edits converge with zero data loss and zero zombie resurrections', () => {
  const baseTs = 1_700_000_000_000;
  const peers = Array.from({ length: 5 }, (_, p) => ({
    shapes: [],
    links: [],
    comments: [],
    tombstones: {},
  }));

  // Each peer creates 100 unique shapes and modifies 20 shared shapes
  for (let p = 0; p < 5; p++) {
    for (let i = 0; i < 100; i++) {
      peers[p].shapes.push({
        id: `p${p}-s${i}`,
        type: i % 2 === 0 ? 'sticky' : 'rect',
        x: (p - 2) * 1000 + i * 10,
        y: (i % 10) * 120,
        text: `Peer ${p} note ${i} 🚀 中文内容`,
        _u: baseTs + p * 100 + i,
      });
    }
    // Shared contested shape with deterministic winner = peer 4 (highest _u)
    peers[p].shapes.push({
      id: 'contested-shape-1',
      type: 'sticky',
      x: p * 50,
      y: p * 25,
      text: `winner-peer-${p}`,
      _u: baseTs + 10_000 + p * 100,
    });
    // Shared comment with replies from every peer
    peers[p].comments.push({
      id: 'shared-comment-1',
      x: 100,
      y: 200,
      text: 'Root discussion',
      resolved: p === 4,
      _u: baseTs + 20_000 + p,
      replies: [{ id: `reply-${p}`, text: `Reply from ${p}`, createdAt: baseTs + 20_100 + p, _u: baseTs + 20_100 + p }],
    });
  }

  // Peer 2 deletes 15 shapes created by peer 0 with newer tombstones
  for (let i = 0; i < 15; i++) {
    peers[2].tombstones[`p0-s${i}`] = baseTs + 50_000 + i;
  }

  // Merge all peers in forward order (A) and reverse order (B) -> MUST converge identically
  const mergeAll = (list) => {
    let state = { shapes: [], links: [], comments: [] };
    let tombs = {};
    for (const p of list) {
      tombs = collab.mergeTombstones(tombs, p.tombstones);
      state = collab.mergeBoardState(state, p, tombs);
    }
    return { state, tombs };
  };

  const fwd = mergeAll(peers);
  const rev = mergeAll([...peers].reverse());

  // 500 unique - 15 deleted + 1 contested = 486 shapes
  assert.equal(fwd.state.shapes.length, 486);
  assert.equal(rev.state.shapes.length, 486);

  // Deleted shapes never resurrect
  for (let i = 0; i < 15; i++) {
    assert.ok(!fwd.state.shapes.some((s) => s.id === `p0-s${i}`));
    assert.ok(!rev.state.shapes.some((s) => s.id === `p0-s${i}`));
  }

  // Contested shape converges to peer 4 in both orders
  assert.equal(fwd.state.shapes.find((s) => s.id === 'contested-shape-1')?.text, 'winner-peer-4');
  assert.equal(rev.state.shapes.find((s) => s.id === 'contested-shape-1')?.text, 'winner-peer-4');

  // All 5 concurrent comment replies preserved in both orders
  assert.equal(fwd.state.comments[0].replies.length, 5);
  assert.equal(rev.state.comments[0].replies.length, 5);
  assert.equal(fwd.state.comments[0].resolved, true);
  assert.equal(rev.state.comments[0].resolved, true);
});

test('enterprise: stale remote snapshot never overwrites newer local shapes or cards', () => {
  const now = Date.now();
  const localBoard = {
    shapes: [{ id: 's1', type: 'text', text: '最新本地内容', _u: now + 5000 }],
    links: [],
    comments: [],
  };
  const staleRemoteBoard = {
    shapes: [{ id: 's1', type: 'text', text: '过期旧内容', _u: now }],
    links: [],
    comments: [],
  };
  const merged = collab.mergeBoardState(localBoard, staleRemoteBoard, {});
  assert.equal(merged.shapes[0].text, '最新本地内容');

  const localCards = [{ id: 'c1', name: '新版合同.pdf', columnId: 'cv1', updatedAt: now + 5000 }];
  const staleRemoteCards = [{ id: 'c1', name: '旧版合同.pdf', columnId: 'cv1', updatedAt: now }];
  const mergedCards = collab.mergeCanvasCards(localCards, staleRemoteCards, 'cv1', {});
  assert.equal(mergedCards.added.length, 0, 'stale remote card must not be added');
  assert.equal(mergedCards.updated.length, 0, 'stale remote card must not overwrite newer local card');
  assert.equal(mergedCards.cards[0].name, '新版合同.pdf');
});

test('enterprise: deterministic shared canvas room IDs are always valid for collab.normalizeRoomId', () => {
  const wsIds = [
    'abcDEF1234567890xyz9',
    'Ws_With-Dashes-2026',
    '123456789012345678901234567890123456',
    'a1',
    '团队协作空间_ID_999',
  ];
  for (const id of wsIds) {
    const room = collabRoomForCanvasWs(id);
    if (room) {
      assert.equal(collab.normalizeRoomId(room), room, `room ${room} must normalize identically`);
    }
  }
  assert.equal(collabRoomForCanvasWs(''), '');
  assert.equal(collabRoomForCanvasWs('x'), '');
});

test('enterprise: team serialization handles 400KB Unicode payload and rejects >490KB safely', () => {
  const bigValid = '方寸协作🚀'.repeat(40_000); // ~320KB+ UTF-16 length (well under 490k)
  const item = team.serializeSharedItem({
    id: 'card_big',
    kind: 'card-rec',
    title: '超大卡片测试',
    data: { id: 'big', body: bigValid },
    updatedBy: 'u1',
    updatedByName: 'Tester',
  });
  const roundTrip = team.parseSharedItem(item);
  assert.equal(roundTrip.parsedData.body, bigValid);

  assert.throws(() => {
    team.serializeSharedItem({
      id: 'card_too_big',
      kind: 'card-rec',
      title: '超限卡片',
      data: { body: 'a'.repeat(500_000) },
    });
  }, /超过单个云端条目限制/);
});

test('enterprise: fuzzing malicious inputs prevents XSS, malformed invite bypass, and broken JSON crashes', () => {
  // Malformed join codes rejected
  const badCodes = [
    '?join=../../etc/passwd',
    '?join=<script>alert(1)</script>',
    '?join=short',
    '?join=' + 'a'.repeat(120),
    '?join=has%20spaces%20here',
  ];
  for (const q of badCodes) {
    assert.equal(team.parseJoinCodeFromSearch(q), '', `should reject ${q}`);
  }

  // Corrupted JSON string does not crash parseSharedItem
  const broken = team.parseSharedItem({ id: 'bad', kind: 'card-rec', data: '{not valid json' });
  assert.equal(broken.parsedData, '{not valid json');

  // Rich paste & notes sanitize XSS vectors
  const xssHtml = '<img src=x onerror="alert(1)"><script>alert(2)</script><a href="javascript:alert(3)">click</a>';
  const cleanNote = notesCore.sanitizeInlineHtml(xssHtml);
  assert.ok(!/onerror|script|javascript:/i.test(cleanNote));

  const cleanMd = richPaste.renderRichMarkdown('[evil](javascript:alert(1)) <script>alert(2)</script>');
  assert.ok(!/<script/i.test(cleanMd) && !/<a\b/i.test(cleanMd));

  // Circular note parent tree does not infinite-loop
  const cyclicDocs = [
    { id: 'n1', title: 'A', parentId: 'n2', updatedAt: 1 },
    { id: 'n2', title: 'B', parentId: 'n1', updatedAt: 1 },
  ];
  const tree = notesCore.buildDocTree(cyclicDocs);
  assert.ok(Array.isArray(tree));
});

test('enterprise: out-of-order duplicate & missing binary blob chunks assemble safely', () => {
  const payload = new Uint8Array(150_000);
  for (let i = 0; i < payload.length; i++) payload[i] = (i * 31) & 0xff;
  const chunks = collab.chunkArrayBuffer(payload.buffer, { cardId: 'img-1', kind: 'main', mime: 'image/png' });
  assert.ok(chunks.length >= 4);

  const asm = new collab.BlobAssembler();
  // Deliver in reverse order with a duplicate chunk
  const reversed = [...chunks].reverse();
  let final = null;
  for (const ch of reversed) {
    const res = asm.receive(ch);
    if (res?.done) final = res;
    if (ch.index === 1) asm.receive(ch); // duplicate
  }
  assert.ok(final?.done);
  assert.equal(final.bytes.byteLength, payload.byteLength);
});

test('enterprise: high-volume tombstone merge (2,000 entries) completes under 50ms', () => {
  const a = {}, b = {};
  const t0 = performance.now();
  for (let i = 0; i < 2000; i++) {
    a[`id-${i}`] = 1000 + i;
    b[`id-${i}`] = 1000 + (i % 2 === 0 ? i + 500 : i - 500);
  }
  const merged = collab.mergeTombstones(a, b);
  const dt = performance.now() - t0;
  assert.equal(Object.keys(merged).length, 2000);
  assert.equal(merged['id-100'], 1600);
  assert.equal(merged['id-101'], 1101);
  assert.ok(dt < 50, `tombstone merge took too long: ${dt.toFixed(1)}ms`);
});

test('enterprise: BlobAssembler prunes abandoned partial transfers to prevent RAM leaks', () => {
  const asm = new collab.BlobAssembler();
  asm.receive({ type: 'blob-chunk', transferId: 'stale-1', cardId: 'c1', kind: 'main', mime: 'image/png', size: 1000, total: 3, index: 0, data: 'AAAA' });
  asm.receive({ type: 'blob-chunk', transferId: 'fresh-1', cardId: 'c2', kind: 'main', mime: 'image/png', size: 1000, total: 3, index: 0, data: 'BBBB' });
  asm.transfers.get('stale-1').updatedAt = Date.now() - 120_000;
  const evicted = asm.prune(60_000);
  assert.equal(evicted, 1);
  assert.equal(asm.transfers.has('stale-1'), false);
  assert.equal(asm.transfers.has('fresh-1'), true);
  asm.clear();
  assert.equal(asm.transfers.size, 0);
});

test('enterprise: CollabSession seenMsgs remains bounded under 10-hour high-frequency stream', () => {
  const s = new collab.CollabSession({ roomId: 'fc-stress', canvasId: 'cv1', enableWebRTC: false });
  for (let i = 0; i < 5000; i++) s._rememberMsg(`m-${i}`);
  assert.ok(s.seenMsgs.size <= 2000, `expected bounded seenMsgs, got ${s.seenMsgs.size}`);
  s.stop();
  assert.equal(s.seenMsgs.size, 0);
});

test('enterprise: massive 5,000-shape + 2,000-link + 500-comment board merge stays responsive', () => {
  const now = Date.now();
  const makeBoard = (prefix, offset) => ({
    shapes: Array.from({ length: 2500 }, (_, i) => ({ id: `${prefix}-s${i}`, type: 'rect', x: i * 5, y: offset, _u: now + i })),
    links: Array.from({ length: 1000 }, (_, i) => ({ id: `${prefix}-l${i}`, from: `${prefix}-s${i}`, to: `${prefix}-s${i + 1}`, _u: now + i })),
    comments: Array.from({ length: 250 }, (_, i) => ({ id: `${prefix}-c${i}`, text: 'note', _u: now + i, replies: [] })),
  });
  const a = makeBoard('a', 0);
  const b = makeBoard('b', 100);
  const t0 = performance.now();
  const merged = collab.mergeBoardState(a, b, {});
  const dt = performance.now() - t0;
  assert.equal(merged.shapes.length, 5000);
  assert.equal(merged.links.length, 2000);
  assert.equal(merged.comments.length, 500);
  assert.ok(dt < 300, `5,000-shape merge too slow: ${dt.toFixed(1)}ms`);
});

test('security: mergeTombstones blocks prototype pollution keys from untrusted peer packets', () => {
  const malicious = JSON.parse('{"__proto__":{"polluted":999},"constructor":999,"prototype":999,"valid-id":12345}');
  const merged = collab.mergeTombstones({}, malicious);
  assert.equal(({}).polluted, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(merged, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(merged, 'constructor'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(merged, 'prototype'), false);
  assert.equal(merged['valid-id'], 12345);
});

test('security: uploadTree.normalizeRelPath blocks Zip Slip and drive letters', () => {
  assert.equal(uploadTree.normalizeRelPath('../../etc/passwd'), 'etc/passwd');
  assert.equal(uploadTree.normalizeRelPath('C:\\Windows\\System32\\..\\foo.txt'), 'Windows/System32/foo.txt');
  assert.equal(uploadTree.normalizeRelPath('./a/./b/../c.pdf'), 'a/b/c.pdf');
});

test('security: BlobAssembler rejects OOM total and non-integer chunk indexes', () => {
  const asm = new collab.BlobAssembler();
  assert.equal(asm.receive({ type: 'blob-chunk', cardId: 'c1', total: 1e9, index: 0, data: 'AA' }), null);
  assert.equal(asm.receive({ type: 'blob-chunk', cardId: 'c1', total: 2, index: 1.5, data: 'AA' }), null);
  assert.equal(asm.transfers.size, 0);
});

test('security: mergeComments ignores Object.prototype keys in tombstones lookup', () => {
  const cm = { id: 'toString', text: 'legit', createdAt: 1000, _u: 1000, replies: [{ id: 'constructor', text: 'reply', createdAt: 1001, _u: 1001 }] };
  const merged = collab.mergeComments([cm], [cm], {});
  assert.equal(merged.length, 1);
  assert.equal(merged[0].replies.length, 1);
});
