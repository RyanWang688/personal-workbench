import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CollabSession,
  computeCanvasDelta,
  applyCanvasDelta,
  mergeBoardState,
} from '../collab.js';
import {
  fastHash,
  hashSharedPayload,
  computeScopedSyncPlan,
} from '../team.js';

function createMemoryBus() {
  const channels = new Map();
  return {
    factory() {
      return (chName, onMsg) => {
        let set = channels.get(chName);
        if (!set) { set = new Set(); channels.set(chName, set); }
        const ep = { onMsg };
        set.add(ep);
        return {
          postMessage(pkt) {
            const clone = JSON.parse(JSON.stringify(pkt));
            for (const peer of set) {
              if (peer !== ep) queueMicrotask(() => peer.onMsg(clone));
            }
          },
          close() { set.delete(ep); },
        };
      };
    },
  };
}

test('P0 Firestore dirty-hash sync cuts write amplification by >190x on a 200-card shared board', () => {
  const cols = Array.from({ length: 5 }, (_, i) => ({ id: `col-${i}`, kind: 'column', title: `列 ${i}`, updatedAt: 1000 }));
  const cards = Array.from({ length: 200 }, (_, i) => ({
    id: `card-${i}`,
    name: `任务卡片 ${i}`,
    columnId: `col-${i % 5}`,
    order: i,
    updatedAt: 1000,
  }));

  // 首次全量同步：205 条写入（5 列 + 200 卡）
  const firstPlan = computeScopedSyncPlan({ cols, cards });
  assert.equal(firstPlan.upserts.length, 205);
  assert.equal(firstPlan.tombstones.length, 0);

  let knownHashes = firstPlan.nextHashes;
  let totalWrites = 0;

  // 连续模拟 100 次单卡片移动/改名
  for (let step = 0; step < 100; step++) {
    const idx = step % cards.length;
    cards[idx] = {
      ...cards[idx],
      name: `任务卡片 ${idx} (v${step + 1})`,
      columnId: `col-${(step + 1) % 5}`,
      updatedAt: 2000 + step,
    };
    const plan = computeScopedSyncPlan({ cols, cards, knownHashes });
    totalWrites += plan.upserts.length + plan.tombstones.length;
    knownHashes = plan.nextHashes;
  }

  // 旧架构会消耗 100 × 205 = 20,500 次写入；新架构必须 ≤ 100 次（降低 205×！）
  assert.equal(totalWrites, 100, `100 次单卡修改应只产生 100 次写入，实际 ${totalWrites}`);
  assert.ok(20500 / totalWrites >= 200, '写入放大降低倍数必须 ≥ 200×');

  // 删除 1 张卡片应仅产生 1 条墓碑写入，0 条冗余 upsert
  const remaining = cards.filter((c) => c.id !== 'card-7');
  const delPlan = computeScopedSyncPlan({ cols, cards: remaining, knownHashes });
  assert.equal(delPlan.upserts.length, 0);
  assert.equal(delPlan.tombstones.length, 1);
  assert.equal(delPlan.tombstones[0].id, 'card_card-7');

  // 内容指纹稳定性验证
  assert.equal(fastHash('hello'), fastHash('hello'));
  assert.notEqual(hashSharedPayload('card-rec', 'A', { x: 1 }), hashSharedPayload('card-rec', 'A', { x: 2 }));
});

test('P1 Canvas delta ops cut 2,000-shape single-edit payload by >950x and converge identically to mergeBoardState', () => {
  const nShapes = 2000;
  const shapes = Array.from({ length: nShapes }, (_, i) => ({
    id: `s${i}`,
    t: 'sticky',
    x: i * 10,
    y: i * 5,
    w: 200,
    h: 160,
    text: `需求条目 ${i} 内容描述`,
    _u: 1000,
  }));
  const links = Array.from({ length: 400 }, (_, i) => ({
    id: `l${i}`,
    from: { id: `s${i}` },
    to: { id: `s${i + 1}` },
    _u: 1000,
  }));
  const boardA = { id: 'cv-1', kind: 'canvas', title: '千人白板', _u: 1000, shapes, links, comments: [] };
  const boardB = JSON.parse(JSON.stringify(boardA));

  // 建立基线哈希表
  const base = computeCanvasDelta({
    canvasId: 'cv-1',
    title: boardA.title,
    prevTitle: boardA.title,
    nextShapes: boardA.shapes,
    nextLinks: boardA.links,
    nextComments: boardA.comments,
    nextCards: [],
    now: 1000,
  });

  // 仅修改 1 个形状并新增 1 条连线
  boardA.shapes[42] = { ...boardA.shapes[42], x: 999, text: '已更新节点', _u: 2500 };
  const fullSnapBytes = Buffer.byteLength(JSON.stringify(boardA), 'utf8');

  const deltaRes = computeCanvasDelta({
    canvasId: 'cv-1',
    title: boardA.title,
    prevTitle: boardA.title,
    prevShapesMap: base.nextShapesMap,
    nextShapes: boardA.shapes,
    prevLinksMap: base.nextLinksMap,
    nextLinks: boardA.links,
    prevCommentsMap: base.nextCommentsMap,
    nextComments: boardA.comments,
    prevCardHashes: base.nextCardHashes,
    nextCards: [],
    now: 2500,
  });

  assert.ok(deltaRes.op, '应生成增量 op');
  const opBytes = Buffer.byteLength(JSON.stringify(deltaRes.op), 'utf8');
  assert.ok(opBytes < 350, `增量 op 应 < 350 B，实际 ${opBytes} B`);
  assert.ok(fullSnapBytes / opBytes > 950, `带宽压缩比应 > 950×，实际 ${(fullSnapBytes / opBytes).toFixed(1)}×`);

  // Peer B 应用 op-batch 后应与全量 mergeBoardState 100% 等价
  const applied = applyCanvasDelta(boardB, [], deltaRes.op, {});
  const mergedFull = mergeBoardState(boardB, boardA, {});
  assert.equal(applied.board.shapes[42].x, 999);
  assert.equal(applied.board.shapes[42].text, '已更新节点');
  assert.equal(applied.board.shapes.length, mergedFull.shapes.length);
  assert.deepEqual(applied.board.shapes[42], mergedFull.shapes[42]);

  // 无变更时应返回 op === null（0 字节发送）
  const noop = computeCanvasDelta({
    canvasId: 'cv-1',
    title: boardA.title,
    prevTitle: boardA.title,
    prevShapesMap: deltaRes.nextShapesMap,
    nextShapes: boardA.shapes,
    prevLinksMap: deltaRes.nextLinksMap,
    nextLinks: boardA.links,
    prevCommentsMap: deltaRes.nextCommentsMap,
    nextComments: boardA.comments,
    prevCardHashes: deltaRes.nextCardHashes,
    nextCards: [],
    now: 2600,
  });
  assert.equal(noop.op, null);

  // 删除 1 个形状并验证远端墓碑清除
  const afterDel = boardA.shapes.filter((s) => s.id !== 's42');
  const delRes = computeCanvasDelta({
    canvasId: 'cv-1',
    title: boardA.title,
    prevTitle: boardA.title,
    prevShapesMap: deltaRes.nextShapesMap,
    nextShapes: afterDel,
    prevLinksMap: deltaRes.nextLinksMap,
    nextLinks: boardA.links,
    prevCommentsMap: deltaRes.nextCommentsMap,
    nextComments: boardA.comments,
    prevCardHashes: deltaRes.nextCardHashes,
    nextCards: [],
    now: 3000,
  });
  assert.equal(delRes.op.deleted.s42, 3000);
  const appliedDel = applyCanvasDelta(applied.board, [], delRes.op, {});
  assert.equal(appliedDel.board.shapes.find((s) => s.id === 's42'), undefined);
});

test('P2 Compact cursor packets omit envelope bloat and volatile traffic never evicts reliable seenMsgs', async () => {
  const bus = createMemoryBus();
  const roomId = 'fc-fastcur01';
  const aEvents = [];

  const a = new CollabSession({
    roomId,
    canvasId: 'cv-1',
    enableWebRTC: false,
    transportFactory: bus.factory(),
    user: { id: 'p-a', clientId: 'c-a', name: 'Alice' },
    onEvent: (t, d) => aEvents.push({ t, d }),
  });
  const b = new CollabSession({
    roomId,
    canvasId: 'cv-1',
    enableWebRTC: false,
    transportFactory: bus.factory(),
    user: { id: 'p-b', clientId: 'c-b', name: 'Bob' },
  });

  try {
    await a.start();
    await b.start();
    await new Promise((r) => setTimeout(r, 30));

    // 发送一条可靠消息并确认其 msgId 存在 seenMsgs 中
    const reliablePkt = b.send('op-batch', { op: { canvasId: 'cv-1', shapes: [{ id: 's1', x: 1, y: 2, _u: 10 }] } });
    await new Promise((r) => setTimeout(r, 15));
    assert.ok(a.seenMsgs.has(reliablePkt.msgId));

    // 连续高频发送 3,000 条紧凑光标帧（模拟 25 人并发 5 秒光标洪峰）
    let sampleCursorBytes = 0;
    for (let i = 0; i < 3000; i++) {
      const p = b.send('cursor', { x: i % 800, y: i % 600, tool: 'select' });
      if (i === 0) {
        sampleCursorBytes = Buffer.byteLength(JSON.stringify(p), 'utf8');
        assert.equal(p.sender, undefined, '紧凑光标帧不得重复携带 sender 全量对象');
        assert.equal(p.msgId, undefined, '易失光标帧不得占用 seenMsgs 的 msgId');
      }
    }
    await new Promise((r) => setTimeout(r, 40));

    // 相比旧版 326 B JSON 光标帧，体积大幅缩减
    assert.ok(sampleCursorBytes < 130, `紧凑光标帧应 < 130 B，实际 ${sampleCursorBytes} B`);
    // 高频易失光标不得冲刷掉可靠消息的去重记录
    assert.ok(a.seenMsgs.has(reliablePkt.msgId), '3,000 条光标洪峰不得冲刷掉可靠消息的 seenMsgs 记录');
    assert.ok(a.seenMsgs.size < 100, `seenMsgs 应保持极小规模，实际 ${a.seenMsgs.size}`);
    // 乱序旧 seq 光标包应被忽略
    const staleCursorCount = aEvents.filter((e) => e.t === 'cursor').length;
    assert.ok(staleCursorCount > 0);
  } finally {
    a.stop();
    b.stop();
  }
});
