import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CollabSession,
  mergeBoardState,
  mergeCanvasCards,
  mergeTombstones,
} from '../collab.js';
import {
  computeScopedSyncPlan,
  serializeSharedItem,
  parseSharedItem,
  buildInviteUrl,
  parseJoinCodeFromSearch,
} from '../team.js';
import {
  escapeDriveQueryValue,
  buildMultipartBody,
  hasValidToken,
  getTokenRemainingMs,
  getCachedToken,
  clearToken,
} from '../gdrive.js';
import {
  hasPendingSnapshot,
  scheduleAutoSnapshot,
  STATE_FILE,
} from '../db.js';

/** 内存消息总线：模拟 BroadcastChannel / WebRTC 多节点网络（支持断网分区与伪造包注入） */
function createMemoryBus() {
  const channels = new Map(); // chName -> Set<{ handler, partitioned }>
  return {
    factory( peerTag = '' ) {
      return (chName, onMsg) => {
        let set = channels.get(chName);
        if (!set) {
          set = new Set();
          channels.set(chName, set);
        }
        const endpoint = { tag: peerTag, onMsg, offline: false };
        set.add(endpoint);
        return {
          endpoint,
          postMessage(pkt) {
            if (endpoint.offline) return;
            for (const peer of set) {
              if (peer !== endpoint && !peer.offline) {
                const clone = JSON.parse(JSON.stringify(pkt));
                queueMicrotask(() => peer.onMsg(clone));
              }
            }
          },
          close() {
            set.delete(endpoint);
          },
        };
      };
    },
    injectRaw(chName, rawPkt) {
      const set = channels.get(chName);
      if (!set) return;
      for (const peer of set) {
        if (!peer.offline) {
          const clone = JSON.parse(JSON.stringify(rawPkt));
          peer.onMsg(clone);
        }
      }
    },
  };
}

const tick = (ms = 25) => new Promise((r) => setTimeout(r, ms));

test('Enterprise Collab E2E: Owner + Editor + ReadOnly Viewer permissions, cursors, blobs, and forged packet rejection', async () => {
  const bus = createMemoryBus();
  const roomId = 'fc-enterprise01';
  const chName = `fangcun-collab-${roomId}`;

  let ownerBoard = {
    canvasId: 'cv-1',
    title: '架构评审白板',
    _u: 1000,
    shapes: [{ id: 'sh-1', t: 'sticky', x: 100, y: 120, w: 200, h: 160, text: '初始需求', _u: 1000 }],
    links: [],
    comments: [],
    cards: [{ id: 'card-pdf', kind: 'file', name: 'spec.pdf', columnId: 'cv-1', x: 400, y: 120, updatedAt: 1000 }],
  };

  const sampleBytes = new Uint8Array(96 * 1024); // 96 KB 跨多块分片传输
  for (let i = 0; i < sampleBytes.length; i++) sampleBytes[i] = (i * 31) & 0xff;
  const sampleBlob = new Blob([sampleBytes], { type: 'application/pdf' });

  const ownerEvents = [];
  const editorEvents = [];
  const viewerEvents = [];
  let viewerReceivedBytes = null;

  const owner = new CollabSession({
    roomId,
    canvasId: 'cv-1',
    joining: false,
    enableWebRTC: false,
    transportFactory: bus.factory('owner'),
    user: { id: 'u-owner', clientId: 'c-owner', name: 'Ryan (Owner)', readOnly: false },
    getSnapshot: () => ownerBoard,
    getBlobById: async (id) => (id === 'card-pdf' ? sampleBlob : null),
    onEvent: (type, detail) => ownerEvents.push({ type, detail }),
  });

  const editor = new CollabSession({
    roomId,
    canvasId: 'cv-1',
    joining: true,
    enableWebRTC: false,
    transportFactory: bus.factory('editor'),
    user: { id: 'u-editor', clientId: 'c-editor', name: 'Alice (Editor)', readOnly: false },
    onEvent: (type, detail) => editorEvents.push({ type, detail }),
  });

  const viewer = new CollabSession({
    roomId,
    canvasId: 'cv-1',
    joining: true,
    enableWebRTC: false,
    transportFactory: bus.factory('viewer'),
    user: { id: 'u-viewer', clientId: 'c-viewer', name: 'Bob (Viewer)', readOnly: true },
    onEvent: (type, detail) => {
      viewerEvents.push({ type, detail });
      if (type === 'blob-progress' && detail.done) viewerReceivedBytes = detail.bytes;
    },
  });

  try {
    await owner.start();
    await editor.start();
    await viewer.start();
    await tick(40);

    // 1. Editor 与 Viewer 均应收到 Owner 的 welcome 初始快照
    assert.ok(editorEvents.some((e) => e.type === 'welcome' && e.detail.snapshot?.title === '架构评审白板'));
    assert.ok(viewerEvents.some((e) => e.type === 'welcome' && e.detail.snapshot?.shapes?.length === 1));
    editor.markSynced('cv-1');
    viewer.markSynced('cv-1');

    // 2. 三方实时光标同步：Viewer 虽然只读，仍可正常广播自己的阅读光标与视角
    viewer.send('cursor', { x: 256, y: 312, tool: 'select', action: '正在查看' });
    await tick(20);
    const ownerSawViewer = owner.getPeers().find((p) => p.id === 'u-viewer');
    assert.ok(ownerSawViewer, 'Owner 应能看到只读访客在线');
    assert.equal(ownerSawViewer.readOnly, true);
    assert.equal(ownerSawViewer.x, 256);
    assert.equal(ownerSawViewer.y, 312);

    // 3. Editor 发起实时形状拖拽与画布同步，Owner 和 Viewer 都能收到
    const editedSnap = {
      ...ownerBoard,
      _u: 2000,
      shapes: [
        ...ownerBoard.shapes,
        { id: 'sh-2', t: 'rect', x: 360, y: 260, w: 180, h: 100, text: '协作者新增模块', _u: 2000 },
      ],
    };
    assert.ok(editor.send('shape-live', { canvasId: 'cv-1', shapes: [editedSnap.shapes[1]] }));
    assert.ok(editor.send('board-sync', { snapshot: editedSnap, tombstones: {} }));
    await tick(30);

    assert.ok(ownerEvents.some((e) => e.type === 'board-sync' && e.detail.snapshot.shapes.length === 2));
    assert.ok(viewerEvents.some((e) => e.type === 'board-sync' && e.detail.snapshot.shapes.length === 2));

    // 4. Viewer 请求大文件二进制分片（blob-req），Owner 正常切片响应并在 Viewer 端完整重组
    viewer.requestBlob('card-pdf', 'main');
    await tick(120);
    assert.ok(viewerReceivedBytes, '只读成员应能正常拉取画布附件内容进行预览');
    assert.equal(viewerReceivedBytes.length, sampleBytes.length);
    assert.deepEqual(viewerReceivedBytes.slice(0, 64), sampleBytes.slice(0, 64));
    assert.deepEqual(viewerReceivedBytes.slice(-64), sampleBytes.slice(-64));

    // 5. Viewer 本地调用 send() 发送任何变更类数据包均被拦截返回 null
    for (const mutType of CollabSession.MUTATION_TYPES) {
      const res = viewer.send(mutType, { snapshot: { title: 'HACKED' }, shapes: [{ id: 'hack' }] });
      assert.equal(res, null, `只读访客发送 ${mutType} 必须在客户端被拦截`);
    }

    // 6. 对抗性安全测试：假设恶意只读访客绕过前端并在通道上直接注入伪造的 board-sync / shape-live / tombstones
    const ownerBoardSyncCountBefore = ownerEvents.filter((e) => e.type === 'board-sync').length;
    const ownerShapeLiveCountBefore = ownerEvents.filter((e) => e.type === 'shape-live').length;
    bus.injectRaw(chName, {
      msgId: 'forged-msg-1',
      roomId,
      senderId: 'u-viewer',
      sender: { id: 'u-viewer', clientId: 'c-viewer', name: 'Bob (Viewer)', readOnly: true },
      ts: Date.now(),
      type: 'board-sync',
      snapshot: { canvasId: 'cv-1', title: 'TAMPERED_BY_VIEWER', _u: 999999, shapes: [] },
      tombstones: { 'sh-1': 999999 },
    });
    // 甚至把 sender.readOnly 伪装成 false，但 senderId 仍是已登记为 readOnly 的 u-viewer
    bus.injectRaw(chName, {
      msgId: 'forged-msg-2',
      roomId,
      senderId: 'u-viewer',
      sender: { id: 'u-viewer', clientId: 'c-viewer', name: 'Bob (Viewer)' },
      ts: Date.now(),
      type: 'shape-live',
      canvasId: 'cv-1',
      shapes: [{ id: 'sh-1', text: 'FORGED_LIVE' }],
    });
    await tick(30);

    assert.equal(ownerEvents.filter((e) => e.type === 'board-sync').length, ownerBoardSyncCountBefore);
    assert.equal(ownerEvents.filter((e) => e.type === 'shape-live').length, ownerShapeLiveCountBefore);
    assert.equal(owner.tombstones['sh-1'], undefined, '只读节点伪造的删除墓碑不得污染房主状态');

    // 7. 房主动态授予编辑权限后（updateSelf({ readOnly: false })），即可正常发送变更
    viewer.updateSelf({ readOnly: false });
    await tick(20);
    const pktAfterUpgrade = viewer.send('shape-live', {
      canvasId: 'cv-1',
      shapes: [{ id: 'sh-3', t: 'sticky', x: 50, y: 50, w: 160, h: 160, text: '升级为可编辑后写入', _u: 3000 }],
    });
    assert.ok(pktAfterUpgrade);
    await tick(25);
    assert.equal(ownerEvents.filter((e) => e.type === 'shape-live').length, ownerShapeLiveCountBefore + 1);
  } finally {
    owner.stop();
    editor.stop();
    viewer.stop();
  }
});

test('Scoped Sharing & Anti-Zombie Deletion Tombstones: board, nested folders, and invite isolation', () => {
  // 邀请链接生成与解析
  const url = buildInviteUrl('AbCdEfGh23456789', 'https://ryanwang688.github.io', '/personal-workbench/');
  assert.equal(url, 'https://ryanwang688.github.io/personal-workbench/?join=AbCdEfGh23456789');
  assert.equal(parseJoinCodeFromSearch('?join=AbCdEfGh23456789'), 'AbCdEfGh23456789');
  assert.equal(parseJoinCodeFromSearch('?join=bad<script>'), '');

  // 初始共享项目区：1 个根文件夹 + 1 个子文件夹 + 3 张文件卡片
  const initialCols = [
    { id: 'fld-root', kind: 'folder', title: '客户 A 交付区', updatedAt: 100 },
    { id: 'fld-sub', kind: 'folder', parentId: 'fld-root', title: '第一期设计稿', updatedAt: 100 },
  ];
  const initialCards = [
    { id: 'c1', name: '报价单.pdf', columnId: 'fld-root', updatedAt: 100 },
    { id: 'c2', name: '首页视觉.png', columnId: 'fld-sub', updatedAt: 100 },
    { id: 'c3', name: '临时草稿.txt', columnId: 'fld-sub', updatedAt: 100 },
  ];

  const plan1 = computeScopedSyncPlan({ cols: initialCols, cards: initialCards });
  assert.equal(plan1.upserts.length, 5);
  assert.equal(plan1.tombstones.length, 0);

  // 模拟序列化落库到 Firestore 后再读取
  const remoteSnapshot1 = [
    parseSharedItem(serializeSharedItem({
      id: '__meta__',
      kind: 'share-meta',
      title: '客户 A 交付区',
      data: { resourceType: 'folder', resourceId: 'fld-root', title: '客户 A 交付区' },
    })),
    ...plan1.upserts.map((u) => parseSharedItem(serializeSharedItem(u))),
  ];

  // 协作者删除了子文件夹 fld-sub 并将 c3 移出该共享项目区（仅保留 fld-root 与 c1）
  const nextCols = [{ id: 'fld-root', kind: 'folder', title: '客户 A 交付区', updatedAt: 220 }];
  const nextCards = [{ id: 'c1', name: '报价单_v2.pdf', columnId: 'fld-root', updatedAt: 220 }];

  const plan2 = computeScopedSyncPlan({
    cols: nextCols,
    cards: nextCards,
    knownIds: plan1.presentIds,
    remoteItems: remoteSnapshot1,
  });

  assert.equal(plan2.upserts.length, 2);
  assert.deepEqual(
    plan2.tombstones.map((t) => ({ id: t.id, kind: t.kind, deleted: t.deleted })).sort((a, b) => a.id.localeCompare(b.id)),
    [
      { id: 'card_c2', kind: 'card-rec', deleted: true },
      { id: 'card_c3', kind: 'card-rec', deleted: true },
      { id: 'col_fld-sub', kind: 'column-rec', deleted: true },
    ],
  );

  // 墓碑序列化校检（确保不违背 Firestore 字段契约）
  for (const tomb of plan2.tombstones) {
    const doc = serializeSharedItem({ ...tomb, updatedBy: 'u-editor', updatedByName: 'Alice' });
    assert.equal(doc.deleted, true);
    assert.equal(doc.data, '');
    const parsed = parseSharedItem(doc);
    assert.equal(parsed.deleted, true);
  }

  // 第三次增量同步：无新增删除时不再重复写墓碑
  const plan3 = computeScopedSyncPlan({
    cols: nextCols,
    cards: nextCards,
    knownIds: plan2.presentIds,
  });
  assert.equal(plan3.tombstones.length, 0);
});

test('Offline-to-Online 3-Peer Network Partition: 6-permutation CRDT convergence & tombstone dominance', () => {
  const baseBoard = {
    id: 'cv-shared',
    kind: 'canvas',
    title: '产品路线图',
    _u: 1000,
    shapes: [
      { id: 's1', t: 'sticky', x: 0, y: 0, w: 180, h: 180, text: 'Q1 目标', _u: 1000 },
      { id: 's2', t: 'sticky', x: 240, y: 0, w: 180, h: 180, text: '待废弃模块', _u: 1000 },
      { id: 's3', t: 'rect', x: 480, y: 0, w: 220, h: 120, text: '云端存储层', _u: 1000 },
    ],
    links: [],
    comments: [
      {
        id: 'cm1',
        x: 120,
        y: 80,
        text: '请确认移动端适配方案',
        resolved: false,
        createdAt: 1000,
        _u: 1000,
        replies: [{ id: 'r1', text: '收到', createdAt: 1010, _u: 1010 }],
      },
    ],
  };
  const baseCards = [
    { id: 'k1', kind: 'file', name: 'roadmap.pdf', columnId: 'cv-shared', x: 100, y: 300, updatedAt: 1000 },
    { id: 'k2', kind: 'note', name: '旧备注', columnId: 'cv-shared', x: 380, y: 300, updatedAt: 1000 },
  ];

  // Peer A 离线操作：更新 s1 文案（_u: 2100），删除 s2（tombstone: 2200），给 cm1 添加新回复（_u: 2150），新增卡片 k3
  const stateA = {
    board: {
      ...JSON.parse(JSON.stringify(baseBoard)),
      _u: 2100,
      shapes: [
        { id: 's1', t: 'sticky', x: 20, y: 10, w: 180, h: 180, text: 'Q1 手机端+PC端企业级交付', _u: 2100 },
        { id: 's3', t: 'rect', x: 480, y: 0, w: 220, h: 120, text: '云端存储层', _u: 1000 },
      ],
      comments: [
        {
          id: 'cm1',
          x: 120,
          y: 80,
          text: '请确认移动端适配方案',
          resolved: false,
          createdAt: 1000,
          _u: 1000,
          replies: [
            { id: 'r1', text: '收到', createdAt: 1010, _u: 1010 },
            { id: 'r2', text: '已完成双指缩放与底部工具坞', createdAt: 2150, _u: 2150 },
          ],
        },
      ],
    },
    cards: [
      baseCards[0],
      baseCards[1],
      { id: 'k3', kind: 'file', name: 'mobile-audit.png', columnId: 'cv-shared', x: 640, y: 300, updatedAt: 2180 },
    ],
    tombstones: { s2: 2200 },
  };

  // Peer B 离线操作：不知情地编辑了 s2（_u: 1800 < tombstone 2200，合并后应被墓碑淘汰）、调整 s3（_u: 2300）、将 cm1 标记为已解决（_u: 2400）、删除 k2（tombstone: 2350）
  const stateB = {
    board: {
      ...JSON.parse(JSON.stringify(baseBoard)),
      title: '2027 企业级产品路线图',
      _u: 2300,
      shapes: [
        baseBoard.shapes[0],
        { id: 's2', t: 'sticky', x: 250, y: 10, w: 180, h: 180, text: '离线旧修改应被删除墓碑胜出', _u: 1800 },
        { id: 's3', t: 'rect', x: 500, y: 20, w: 260, h: 140, text: 'Google Drive + Firestore 双擎云端', _u: 2300 },
      ],
      comments: [
        {
          id: 'cm1',
          x: 120,
          y: 80,
          text: '请确认移动端适配方案',
          resolved: true,
          createdAt: 1000,
          _u: 2400,
          replies: [{ id: 'r1', text: '收到', createdAt: 1010, _u: 1010 }],
        },
      ],
    },
    cards: [{ ...baseCards[0], x: 140, y: 320, updatedAt: 2310 }],
    tombstones: { k2: 2350 },
  };

  // Peer C 离线操作：新增连线 l1（s1 -> s3）与形状 s4
  const stateC = {
    board: {
      ...JSON.parse(JSON.stringify(baseBoard)),
      _u: 1950,
      shapes: [
        ...JSON.parse(JSON.stringify(baseBoard.shapes)),
        { id: 's4', t: 'diamond', x: 260, y: 200, w: 140, h: 140, text: '质量门禁', _u: 2250 },
      ],
      links: [{ id: 'l1', from: { id: 's1' }, to: { id: 's3' }, _u: 2260 }],
    },
    cards: JSON.parse(JSON.stringify(baseCards)),
    tombstones: {},
  };

  const peers = { A: stateA, B: stateB, C: stateC };
  const orders = [
    ['A', 'B', 'C'],
    ['A', 'C', 'B'],
    ['B', 'A', 'C'],
    ['B', 'C', 'A'],
    ['C', 'A', 'B'],
    ['C', 'B', 'A'],
  ];

  const results = orders.map((ord) => {
    let tombs = {};
    for (const k of ord) tombs = mergeTombstones(tombs, peers[k].tombstones);

    let board = JSON.parse(JSON.stringify(peers[ord[0]].board));
    let cards = JSON.parse(JSON.stringify(peers[ord[0]].cards));
    // 先把首节点自身与全局墓碑对齐，再依次合并其余节点
    board = mergeBoardState(board, board, tombs);
    cards = mergeCanvasCards(cards, cards, 'cv-shared', tombs).cards;

    for (let i = 1; i < ord.length; i++) {
      const next = peers[ord[i]];
      board = mergeBoardState(board, next.board, tombs);
      cards = mergeCanvasCards(cards, next.cards, 'cv-shared', tombs).cards;
    }
    return {
      title: board.title,
      shapes: [...board.shapes].sort((a, b) => a.id.localeCompare(b.id)),
      links: [...board.links].sort((a, b) => a.id.localeCompare(b.id)),
      comments: board.comments,
      cards: [...cards].sort((a, b) => a.id.localeCompare(b.id)),
    };
  });

  const canonical = results[0];
  assert.equal(canonical.title, '2027 企业级产品路线图');
  assert.deepEqual(canonical.shapes.map((s) => s.id), ['s1', 's3', 's4'], 's2 必须被删除墓碑彻底清除');
  assert.equal(canonical.shapes.find((s) => s.id === 's1').text, 'Q1 手机端+PC端企业级交付');
  assert.equal(canonical.shapes.find((s) => s.id === 's3').text, 'Google Drive + Firestore 双擎云端');
  assert.equal(canonical.links.length, 1);
  assert.equal(canonical.comments[0].resolved, true, 'Peer B 的已解决状态（_u: 2400）必须保留');
  assert.equal(canonical.comments[0].replies.length, 2, 'Peer A 新增的回复 r2 必须与 Peer B 的已解决状态无损合并');
  assert.deepEqual(canonical.cards.map((c) => c.id), ['k1', 'k3'], 'k2 必须被删除墓碑清除且 k3 保留');
  assert.equal(canonical.cards.find((c) => c.id === 'k1').x, 140);

  for (let i = 1; i < results.length; i++) {
    assert.deepEqual(results[i], canonical, `合并顺序 ${orders[i].join('->')} 必须与 ${orders[0].join('->')} 100% 收敛一致`);
  }
});

test('Cloud Storage Resilience: Google Drive token persistence/expiry, query escaping, multipart state & db snapshot dirty flag', async () => {
  // 1. Google Drive 查询转义防注入
  assert.equal(escapeDriveQueryValue("O'Reilly\\2027's Plan"), "O\\'Reilly\\\\2027\\'s Plan");

  // 2. Multipart 状态快照封装完整性（含中文元数据与双端结构）
  const samplePayload = JSON.stringify({
    app: 'personal-workbench',
    version: 1,
    updatedAt: 1798200000000,
    columns: [{ id: 'default-board', kind: 'board', title: '方寸主看板' }],
    cards: [{ id: 'c-1', name: '架构规范.md', columnId: 'inbox' }],
  });
  const mp = buildMultipartBody({
    metadata: { name: STATE_FILE, mimeType: 'application/json', parents: ['rootFolder123'] },
    content: samplePayload,
    boundary: 'fc_test_bound',
  });
  assert.equal(mp.contentType, 'multipart/related; boundary=fc_test_bound');
  const rawBody = await mp.blob.text();
  assert.ok(rawBody.includes(`"name":"${STATE_FILE}"`));
  assert.ok(rawBody.includes('"方寸主看板"'));
  assert.ok(rawBody.endsWith('\r\n--fc_test_bound--'));

  // 3. Google Drive OAuth Token 持久化与临期自动淘汰验证
  const store = new Map();
  const prevLS = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  try {
    clearToken();
    assert.equal(hasValidToken(), false);

    // 写入剩余 45 分钟的有效 token
    const validExp = Date.now() + 45 * 60_000;
    store.set('wb:gdToken', JSON.stringify({ token: 'ya29.valid_enterprise_token', exp: validExp }));
    assert.equal(hasValidToken(), true);
    assert.equal(getCachedToken(), 'ya29.valid_enterprise_token');
    assert.ok(getTokenRemainingMs() > 44 * 60_000);

    // 清理并写入仅剩 10 秒（< 30 秒安全阈值）的即将过期 token，应自动拒绝并清理
    clearToken();
    store.set('wb:gdToken', JSON.stringify({ token: 'ya29.expiring_soon', exp: Date.now() + 10_000 }));
    assert.equal(hasValidToken(), false);
    assert.equal(getCachedToken(), null);
    assert.equal(store.has('wb:gdToken'), false);
  } finally {
    clearToken();
    if (prevLS === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevLS;
  }

  // 4. db.js 离线变更脏标记（snapDirty / hasPendingSnapshot）契约验证
  assert.equal(typeof hasPendingSnapshot, 'function');
  scheduleAutoSnapshot(2500);
  assert.equal(hasPendingSnapshot(), true, '离线编辑触发 scheduleAutoSnapshot 后必须保留待同步脏标记');
});
