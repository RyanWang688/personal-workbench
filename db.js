// IndexedDB 数据层：卡片元数据与文件内容分库存放，写入后回读校验。
const DB_NAME = 'personal-workbench';
const DB_VERSION = 1;
let dbPromise = null;

export function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('当前浏览器不支持 IndexedDB'));
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains('columns')) d.createObjectStore('columns', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('cards')) d.createObjectStore('cards', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('blobs')) d.createObjectStore('blobs', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'key' });
    };
    req.onsuccess = () => {
      const d = req.result;
      d.onversionchange = () => { d.close(); location.reload(); };
      resolve(d);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('数据库被其他标签页占用，请关闭其他标签页后刷新'));
  }).catch((err) => {
    dbPromise = null;
    throw err;
  });
  return dbPromise;
}

const wrap = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

async function tx(stores, mode, fn, { relaxed = false } = {}) {
  const d = await open();
  return new Promise((resolve, reject) => {
    let t;
    if (mode === 'readwrite' && relaxed) {
      try { t = d.transaction(stores, mode, { durability: 'relaxed' }); } catch { t = d.transaction(stores, mode); }
    } else {
      t = d.transaction(stores, mode);
    }
    let out;
    try { out = fn(t); } catch (e) { try { t.abort(); } catch {} return reject(e); }
    t.oncomplete = () => Promise.resolve(out).then(resolve, reject);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('事务已中止'));
  });
}

export const getAll = (store) => tx([store], 'readonly', (t) => wrap(t.objectStore(store).getAll()));
export const put = (store, value) => tx([store], 'readwrite', (t) => { t.objectStore(store).put(value); }, { relaxed: true }).then((r) => { if (store === 'columns' || store === 'cards') scheduleAutoSnapshot(); return r; });
export const putMany = (store, values) => tx([store], 'readwrite', (t) => { const s = t.objectStore(store); values.forEach((v) => s.put(v)); }, { relaxed: true }).then((r) => { if (values?.length && (store === 'columns' || store === 'cards')) scheduleAutoSnapshot(); return r; });
export const del = (store, key) => tx([store], 'readwrite', (t) => { t.objectStore(store).delete(key); }, { relaxed: true }).then((r) => { if (store === 'columns' || store === 'cards') scheduleAutoSnapshot(); return r; });

const getRec = (id) => tx(['blobs'], 'readonly', (t) => wrap(t.objectStore('blobs').get(id)));

// ---------- 扩容：把文件存到电脑上的文件夹（File System Access API，Chrome / Edge） ----------
// blobs 表里，存在文件夹的文件记录为 { id, ext: '<文件名>', type, size }，内容在「所选文件夹/工作台文件/」里。
export const FOLDER_SUB = '工作台文件';
export const folderSupported = () => typeof window.showDirectoryPicker === 'function';
let dirCache, modeCache;
let cloudAdapter = null;
export function setCloudAdapter(adapter) { cloudAdapter = adapter; modeCache = undefined; }
export async function getDir() {
  if (dirCache === undefined) dirCache = await getMeta('dirHandle', null);
  return dirCache;
}
export async function setDir(handle) { dirCache = handle; modeCache = undefined; await setMeta('dirHandle', handle); }
export async function clearDir() { dirCache = null; modeCache = 'idb'; await del('meta', 'dirHandle'); await setMeta('storageMode', 'idb'); }
export async function storageMode() {
  if (modeCache) return modeCache;
  const raw = await getMeta('storageMode', 'idb');
  if (raw === 'gdrive') { modeCache = 'gdrive'; return modeCache; }
  modeCache = (raw === 'folder' && (await getDir())) ? 'folder' : 'idb';
  return modeCache;
}
/** 文件夹访问权限：'granted' | 'prompt' | 'denied' | 'none'；request=true 时会弹出浏览器授权（需在用户点击中调用） */
export async function dirPermission(request = false) {
  const d = await getDir();
  if (!d) return 'none';
  if (!d.queryPermission) return 'granted';
  let p = await d.queryPermission({ mode: 'readwrite' });
  if (p !== 'granted' && request) p = await d.requestPermission({ mode: 'readwrite' }).catch(() => 'denied');
  return p;
}
const permError = () => Object.assign(new Error('需要授权访问存储文件夹'), { code: 'NEED_PERMISSION' });
async function filesDir() {
  const d = await getDir();
  if (!d) throw new Error('未设置存储文件夹');
  if ((await dirPermission()) !== 'granted') throw permError();
  return d.getDirectoryHandle(FOLDER_SUB, { create: true });
}
const safeName = (n) => (n || '文件').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 120);
async function writeExternal(id, name, blob, preResolvedDir = null) {
  const fd = preResolvedDir || await filesDir();
  const fname = `${id.slice(0, 8)}__${safeName(name)}`;
  const fh = await fd.getFileHandle(fname, { create: true });
  const w = await fh.createWritable();
  try {
    await w.write(blob);
    await w.close();
  } catch (e) {
    await w.abort?.().catch(() => {});
    await fd.removeEntry(fname).catch(() => {});
    throw e;
  }
  return fname;
}
async function readExternal(fname, type, preResolvedDir = null) {
  const fd = preResolvedDir || await filesDir();
  try {
    const f = await (await fd.getFileHandle(fname)).getFile();
    return type && f.type !== type ? new File([f], f.name, { type }) : f;
  } catch (e) {
    if (e.code === 'NEED_PERMISSION') throw e;
    throw new Error(`存储文件夹里找不到「${fname.replace(/^[^_]+__/, '')}」，可能被移动或删除了`);
  }
}
async function removeExternal(fname) { try { await (await filesDir()).removeEntry(fname); } catch {} }

export async function getBlob(id) {
  const rec = await getRec(id);
  if (!rec) return null;
  if (rec.gdriveId) {
    if (!cloudAdapter?.download) throw Object.assign(new Error('请先连接 Google Drive 以读取云端文件'), { code: 'NEED_AUTH' });
    return cloudAdapter.download(rec.gdriveId, rec.type, rec.name || id);
  }
  if (rec.ext) return readExternal(rec.ext, rec.type);
  return rec.data;
}
export async function isExternal(id) { return !!(await getRec(id))?.ext; }

/** 扫描当前外部存储文件夹（工作台文件/）里尚未在数据库建立索引的文件，用于清缓存后零拷贝找回 */
export async function scanExternalFolder() {
  const fd = await filesDir();
  const known = new Set();
  const blobs = await getAll('blobs');
  for (const b of blobs) {
    if (b?.ext) known.add(b.ext);
  }
  const unlinked = [];
  let total = 0;
  for await (const [fname, handle] of fd.entries()) {
    if (handle.kind !== 'file') continue;
    total++;
    if (known.has(fname)) continue;
    try {
      const f = await handle.getFile();
      const origName = fname.replace(/^[0-9a-f]{8}__/, '') || fname;
      unlinked.push({ ext: fname, name: origName, size: f.size, type: f.type || '', lastModified: f.lastModified || Date.now() });
    } catch {}
  }
  return { total, unlinked };
}

/** 将外部存储文件夹中的未索引文件直接登记为卡片 + ext 引用（零拷贝，不占额外硬盘空间） */
export async function relinkExternalFiles(items, makeCard, onProgress) {
  const BATCH = 500;
  const created = [];
  for (let i = 0; i < items.length; i += BATCH) {
    const slice = items.slice(i, i + BATCH);
    const cards = [];
    const blobs = [];
    for (const item of slice) {
      const card = makeCard(item);
      cards.push(card);
      blobs.push({ id: card.id, ext: item.ext, type: card.mime || item.type || '', size: item.size });
    }
    await tx(['cards', 'blobs'], 'readwrite', (t) => {
      const cs = t.objectStore('cards');
      const bs = t.objectStore('blobs');
      for (let j = 0; j < cards.length; j++) {
        cs.put(cards[j]);
        bs.put(blobs[j]);
      }
    }, { relaxed: true });
    created.push(...cards);
    onProgress?.(Math.min(i + slice.length, items.length), items.length);
  }
  scheduleAutoSnapshot();
  return created;
}

// ---------- 自动覆写式轻量元数据快照（单一固定文件，永不膨胀磁盘） ----------
// 仅保存结构/笔记/画布/卡片与外部文件引用，真实大文件仍只在「工作台文件/」存一份。
export const STATE_FILE = 'fangcun-state.json';
let snapTimer = 0;
let snapInFlight = false;
let snapQueued = false;
let snapDirty = false;
let snapLastInfo = { at: 0, bytes: 0, error: null };
let onSnapStatus = null;

export function setSnapshotListener(fn) { onSnapStatus = fn; }
export function getSnapshotInfo() { return snapLastInfo; }
export function hasPendingSnapshot() { return snapDirty || Boolean(snapTimer) || snapInFlight; }

export function scheduleAutoSnapshot(delay = 2500) {
  snapDirty = true;
  if (typeof window === 'undefined') return;
  if (snapTimer) clearTimeout(snapTimer);
  snapTimer = setTimeout(() => {
    snapTimer = 0;
    flushAutoSnapshot().catch(() => {});
  }, delay);
}

export async function flushAutoSnapshot({ force = false } = {}) {
  if (snapTimer) { clearTimeout(snapTimer); snapTimer = 0; }
  if (snapInFlight) { snapQueued = true; return null; }
  const mode = await storageMode();
  if (mode !== 'folder' && mode !== 'gdrive') return null;

  snapInFlight = true;
  try {
    const [columns, cards, allBlobs, categories, workCategories] = await Promise.all([
      getAll('columns'),
      getAll('cards'),
      getAll('blobs'),
      getMeta('categories', []),
      getMeta('workCategories', []),
    ]);
    // 只保存轻量的外部/云端文件引用指针（~100B/条），绝不复制大文件本身
    const blobRefs = [];
    for (const b of allBlobs) {
      if (b?.gdriveId) blobRefs.push({ id: b.id, gdriveId: b.gdriveId, name: b.name || '', type: b.type || '', size: b.size || 0 });
      else if (b?.ext) blobRefs.push({ id: b.id, ext: b.ext, type: b.type || '', size: b.size || 0 });
    }
    const payload = {
      app: 'personal-workbench',
      version: 1,
      updatedAt: Date.now(),
      columns,
      cards,
      blobRefs,
      meta: { categories, workCategories },
    };

    if (mode === 'gdrive') {
      if (!cloudAdapter?.isConnected?.() || !cloudAdapter?.writeState) return null;
      const res = await cloudAdapter.writeState(payload);
      snapDirty = false;
      snapLastInfo = { at: payload.updatedAt, bytes: res?.bytes || 0, error: null, cloud: true };
      onSnapStatus?.(snapLastInfo);
      return snapLastInfo;
    }

    const dir = await getDir();
    if (!dir) return null;
    if (!force && (await dirPermission()) !== 'granted') return null;
    const json = JSON.stringify(payload);
    const bytes = new Blob([json]).size;
    // Chrome File System Access API 的 createWritable() 会写入临时交换文件并在 close() 时原子替换同一文件名
    const fh = await dir.getFileHandle(STATE_FILE, { create: true });
    const w = await fh.createWritable();
    try {
      await w.write(json);
      await w.close();
    } catch (e) {
      await w.abort?.().catch(() => {});
      throw e;
    }
    snapDirty = false;
    snapLastInfo = { at: payload.updatedAt, bytes, error: null, cloud: false };
    onSnapStatus?.(snapLastInfo);
    return snapLastInfo;
  } catch (e) {
    snapLastInfo = { ...snapLastInfo, error: e?.message || String(e) };
    onSnapStatus?.(snapLastInfo);
    return null;
  } finally {
    snapInFlight = false;
    if (snapQueued) {
      snapQueued = false;
      scheduleAutoSnapshot(800);
    }
  }
}

export async function readAutoSnapshot(dirHandle = null) {
  const dir = dirHandle || await getDir();
  if (!dir) return null;
  try {
    const fh = await dir.getFileHandle(STATE_FILE);
    const f = await fh.getFile();
    const data = JSON.parse(await f.text());
    if (data?.app !== 'personal-workbench' || !Array.isArray(data.columns) || !Array.isArray(data.cards)) return null;
    return { ...data, bytes: f.size };
  } catch {
    return null;
  }
}

export async function applyAutoSnapshot(data, { merge = false } = {}) {
  if (!data || data.app !== 'personal-workbench') throw new Error('快照文件格式无效');
  const cols = data.columns || [];
  const cards = data.cards || [];
  const refs = data.blobRefs || [];
  const snapTs = Number(data.updatedAt) || 0;
  let curColMap = null;
  let curCardMap = null;
  let curBlobMap = null;
  if (merge) {
    const [curCols, curCards, curBlobs] = await Promise.all([
      getAll('columns'),
      getAll('cards'),
      getAll('blobs'),
    ]);
    curColMap = new Map(curCols.map((c) => [c.id, c]));
    curCardMap = new Map(curCards.map((c) => [c.id, c]));
    curBlobMap = new Map(curBlobs.map((b) => [b.id, b]));
  }
  let putCols = 0;
  let putCards = 0;
  let putRefs = 0;
  await tx(['columns', 'cards', 'blobs'], 'readwrite', (t) => {
    const colStore = t.objectStore('columns');
    const cardStore = t.objectStore('cards');
    const blobStore = t.objectStore('blobs');
    for (const c of cols) {
      if (!c?.id) continue;
      if (curColMap) {
        const lc = curColMap.get(c.id);
        const rt = Number(c.updatedAt ?? c._u ?? snapTs) || 0;
        const lt = Number(lc?.updatedAt ?? lc?._u) || 0;
        if (lc && lt > rt) continue;
      }
      colStore.put(c);
      putCols++;
    }
    for (const c of cards) {
      if (!c?.id) continue;
      if (curCardMap) {
        const lc = curCardMap.get(c.id);
        const rt = Number(c.updatedAt ?? c.trashedAt ?? c.enteredAt ?? c.createdAt ?? snapTs) || 0;
        const lt = Number(lc?.updatedAt ?? lc?.trashedAt ?? lc?.enteredAt ?? lc?.createdAt) || 0;
        if (lc && lt > rt) continue;
      }
      cardStore.put(c);
      putCards++;
    }
    for (const r of refs) {
      if (!r?.id) continue;
      if (curBlobMap) {
        const lb = curBlobMap.get(r.id);
        // 保护离线期间保存在 IndexedDB 本地的二进制 Blob，不被纯指针覆盖
        if (lb?.data && !lb.gdriveId && !lb.ext) continue;
      }
      if (r.gdriveId) {
        blobStore.put({ id: r.id, gdriveId: r.gdriveId, name: r.name || '', type: r.type || '', size: r.size || 0 });
        putRefs++;
      } else if (r.ext) {
        blobStore.put({ id: r.id, ext: r.ext, type: r.type || '', size: r.size || 0 });
        putRefs++;
      }
    }
  }, { relaxed: true });
  for (const key of ['categories', 'workCategories']) {
    const add = data.meta?.[key];
    if (Array.isArray(add) && add.length) {
      const cur = await getMeta(key, []);
      await setMeta(key, [...new Set([...(cur || []), ...add])]);
    }
  }
  if (!snapDirty) {
    snapLastInfo = { at: data.updatedAt || Date.now(), bytes: data.bytes || 0, error: null };
    onSnapStatus?.(snapLastInfo);
  }
  return { columns: putCols, cards: putCards, refs: putRefs };
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && (snapTimer || snapDirty)) flushAutoSnapshot().catch(() => {});
  });
}

/** 批量读取文件内容：合并 IndexedDB 查询并对文件夹读取做有界并发 */
export async function getBlobsBatch(ids = [], { concurrency = 6, onProgress } = {}) {
  const out = new Map();
  const list = [...new Set(ids || [])];
  const total = list.length;
  if (!total) return out;

  const recs = new Map();
  const CHUNK = 64;
  for (let i = 0; i < total; i += CHUNK) {
    const slice = list.slice(i, i + CHUNK);
    const got = await tx(['blobs'], 'readonly', (t) => {
      const store = t.objectStore('blobs');
      return Promise.all(slice.map((id) => wrap(store.get(id)).catch(() => null)));
    });
    slice.forEach((id, j) => { if (got[j]) recs.set(id, got[j]); });
  }

  let fd = null;
  for (const r of recs.values()) {
    if (r.ext) { fd = await filesDir(); break; }
  }

  let done = 0;
  let bytesDone = 0;
  const extQueue = [];
  const gdQueue = [];
  for (const id of list) {
    const rec = recs.get(id);
    if (!rec) {
      out.set(id, null);
      done++;
      onProgress?.({ done, total, bytesDone });
    } else if (rec.gdriveId) {
      gdQueue.push({ id, rec });
    } else if (rec.ext) {
      extQueue.push({ id, rec });
    } else {
      const blob = rec.data || null;
      out.set(id, blob);
      bytesDone += blob?.size || 0;
      done++;
      onProgress?.({ done, total, bytesDone });
    }
  }

  let nextIdx = 0;
  const workers = Math.min(extQueue.length, Math.max(1, concurrency));
  await Promise.all(Array.from({ length: workers }, async () => {
    while (nextIdx < extQueue.length) {
      const { id, rec } = extQueue[nextIdx++];
      try {
        const blob = await readExternal(rec.ext, rec.type, fd);
        out.set(id, blob);
        bytesDone += blob?.size || 0;
      } catch (e) {
        if (e.code === 'NEED_PERMISSION') throw e;
        out.set(id, null);
      }
      done++;
      onProgress?.({ done, total, bytesDone });
    }
  }));

  if (gdQueue.length) {
    if (!cloudAdapter?.download) throw Object.assign(new Error('请先连接 Google Drive 以读取云端文件'), { code: 'NEED_AUTH' });
    let gdIdx = 0;
    const gdWorkers = Math.min(gdQueue.length, 4);
    await Promise.all(Array.from({ length: gdWorkers }, async () => {
      while (gdIdx < gdQueue.length) {
        const { id, rec } = gdQueue[gdIdx++];
        try {
          const blob = await cloudAdapter.download(rec.gdriveId, rec.type, rec.name || id);
          out.set(id, blob);
          bytesDone += blob?.size || 0;
        } catch (e) {
          if (e.code === 'NEED_AUTH') throw e;
          out.set(id, null);
        }
        done++;
        onProgress?.({ done, total, bytesDone });
      }
    }));
  }

  return out;
}

/** 批量写入卡片与文件内容：采用流水线高并发事务（relaxed durability）并在文件夹模式下并发直写磁盘 */
export async function addFilesBatch(items = [], { onProgress } = {}) {
  const list = items || [];
  const total = list.length;
  const ok = [];
  const errors = [];
  if (!total) return { ok, errors };

  const bytesTotal = list.reduce((s, x) => s + (x?.blob?.size || 0), 0);
  let done = 0;
  let bytesDone = 0;

  const curMode = await storageMode();
  if (curMode === 'gdrive') {
    if (!cloudAdapter?.isConnected?.() || !cloudAdapter?.upload) {
      throw Object.assign(new Error('请先连接 Google Drive 后再上传文件'), { code: 'NEED_AUTH' });
    }
    const concurrency = Math.min(total, 4);
    let nextIdx = 0;
    const slots = new Array(total);
    await Promise.all(Array.from({ length: concurrency }, async () => {
      while (nextIdx < total) {
        const i = nextIdx++;
        const item = list[i];
        try {
          const uploaded = await cloudAdapter.upload({ name: item.card.name, blob: item.blob, mime: item.blob.type });
          slots[i] = { item, gdriveId: uploaded.id };
        } catch (error) {
          errors.push({ card: item.card, error });
        } finally {
          bytesDone += item.blob?.size || 0;
          done++;
          onProgress?.({ done, total, bytesDone, bytesTotal });
        }
      }
    }));
    const prepared = slots.filter(Boolean);
    if (prepared.length) {
      await tx(['cards', 'blobs'], 'readwrite', (t) => {
        const bs = t.objectStore('blobs');
        const cs = t.objectStore('cards');
        for (const { item, gdriveId } of prepared) {
          bs.put({ id: item.card.id, gdriveId, name: item.card.name, type: item.blob.type, size: item.blob.size });
          cs.put(item.card);
          ok.push(item.card);
        }
      }, { relaxed: true });
      scheduleAutoSnapshot();
    }
    return { ok, errors };
  }

  const isFolder = curMode === 'folder' && (await dirPermission()) === 'granted';
  if (isFolder) {
    const fd = await filesDir();
    const avgBytes = bytesTotal / total;
    const hasHuge = list.some((x) => (x?.blob?.size || 0) >= 32 * 1024 * 1024);
    const concurrency = Math.min(total, hasHuge ? 4 : avgBytes <= 2 * 1024 * 1024 ? 16 : 8);
    let nextIdx = 0;
    const preparedSlots = new Array(total);

    await Promise.all(Array.from({ length: concurrency }, async () => {
      while (nextIdx < total) {
        const i = nextIdx++;
        const item = list[i];
        try {
          const fname = await writeExternal(item.card.id, item.card.name, item.blob, fd);
          preparedSlots[i] = { item, fname };
        } catch (error) {
          errors.push({ card: item.card, error });
        } finally {
          bytesDone += item.blob?.size || 0;
          done++;
          onProgress?.({ done, total, bytesDone, bytesTotal });
        }
      }
    }));

    const prepared = preparedSlots.filter(Boolean);
    const DB_BATCH = 250;
    const dbSlices = [];
    for (let i = 0; i < prepared.length; i += DB_BATCH) dbSlices.push(prepared.slice(i, i + DB_BATCH));
    const okSlices = new Array(dbSlices.length);
    let sliceIdx = 0;
    const dbWorkers = Math.min(dbSlices.length, 3);
    await Promise.all(Array.from({ length: dbWorkers }, async () => {
      while (sliceIdx < dbSlices.length) {
        const si = sliceIdx++;
        const slice = dbSlices[si];
        try {
          await tx(['cards', 'blobs'], 'readwrite', (t) => {
            const bs = t.objectStore('blobs');
            const cs = t.objectStore('cards');
            for (const { item, fname } of slice) {
              bs.put({ id: item.card.id, ext: fname, type: item.blob.type, size: item.blob.size });
              cs.put(item.card);
            }
          }, { relaxed: true });
          okSlices[si] = slice.map(({ item }) => item.card);
        } catch {
          const fallbackOk = [];
          for (const { item, fname } of slice) {
            try {
              await tx(['cards', 'blobs'], 'readwrite', (t) => {
                t.objectStore('blobs').put({ id: item.card.id, ext: fname, type: item.blob.type, size: item.blob.size });
                t.objectStore('cards').put(item.card);
              }, { relaxed: true });
              fallbackOk.push(item.card);
            } catch (error) {
              await removeExternal(fname);
              errors.push({ card: item.card, error });
            }
          }
          okSlices[si] = fallbackOk;
        }
      }
    }));
    for (const s of okSlices) if (s) ok.push(...s);
    return { ok, errors };
  }

  // IndexedDB 模式：单批扩大至 <= 250 个文件 / <= 96 MB，并行 3 条 relaxed 写入事务流水线
  const MAX_COUNT = 250;
  const MAX_BYTES = 96 * 1024 * 1024;
  const batches = [];
  let idx = 0;
  while (idx < total) {
    const batch = [];
    let batchBytes = 0;
    while (idx < total && batch.length < MAX_COUNT && (batch.length === 0 || batchBytes + (list[idx].blob?.size || 0) <= MAX_BYTES)) {
      const i = idx++;
      batch.push({ idx: i, item: list[i] });
      batchBytes += list[i].blob?.size || 0;
    }
    batches.push(batch);
  }

  const okSlots = new Array(total);
  let batchCursor = 0;
  const TX_CONCURRENCY = Math.min(batches.length, 3);
  await Promise.all(Array.from({ length: TX_CONCURRENCY }, async () => {
    while (batchCursor < batches.length) {
      const batch = batches[batchCursor++];
      try {
        await tx(['cards', 'blobs'], 'readwrite', (t) => {
          const bs = t.objectStore('blobs');
          const cs = t.objectStore('cards');
          for (const { item: { card, blob } } of batch) {
            bs.put({ id: card.id, data: blob, type: blob.type, size: blob.size });
            cs.put(card);
          }
        }, { relaxed: true });
        for (const { idx: gIdx, item: { card, blob } } of batch) {
          okSlots[gIdx] = card;
          bytesDone += blob?.size || 0;
          done++;
        }
        onProgress?.({ done, total, bytesDone, bytesTotal });
      } catch {
        for (const { idx: gIdx, item: { card, blob } } of batch) {
          try {
            await tx(['cards', 'blobs'], 'readwrite', (t) => {
              t.objectStore('blobs').put({ id: card.id, data: blob, type: blob.type, size: blob.size });
              t.objectStore('cards').put(card);
            }, { relaxed: true });
            okSlots[gIdx] = card;
            bytesDone += blob?.size || 0;
          } catch (error) {
            errors.push({ card, error });
          }
          done++;
          onProgress?.({ done, total, bytesDone, bytesTotal });
        }
      }
    }
  }));
  for (const c of okSlots) if (c) ok.push(c);
  return { ok, errors };
}

/** 写入单张卡片 + 文件内容，保持向后兼容 */
export async function addFile(card, blob) {
  const res = await addFilesBatch([{ card, blob }]);
  if (res.errors.length) throw res.errors[0].error;
}

export async function deleteCard(id) {
  const rec = await getRec(id).catch(() => null);
  await tx(['cards', 'blobs'], 'readwrite', (t) => {
    t.objectStore('cards').delete(id);
    t.objectStore('blobs').delete(id);
    t.objectStore('blobs').delete(`thumb:${id}`);
  });
  if (rec?.ext) await removeExternal(rec.ext);
  if (rec?.gdriveId && cloudAdapter?.isConnected?.() && cloudAdapter?.remove) {
    await cloudAdapter.remove(rec.gdriveId).catch(() => {});
  }
  scheduleAutoSnapshot();
}

/** 批量彻底删除卡片元数据、附件及缩略图 */
export async function deleteCardsBatch(ids = []) {
  const list = [...new Set(ids || [])];
  if (!list.length) return;
  const extNames = [];
  const gdIds = [];
  const READ_CHUNK = 128;
  for (let i = 0; i < list.length; i += READ_CHUNK) {
    const slice = list.slice(i, i + READ_CHUNK);
    const recs = await tx(['blobs'], 'readonly', (t) => {
      const bs = t.objectStore('blobs');
      return Promise.all(slice.map((id) => wrap(bs.get(id)).catch(() => null)));
    }).catch(() => []);
    for (const r of recs) {
      if (r?.ext) extNames.push(r.ext);
      if (r?.gdriveId) gdIds.push(r.gdriveId);
    }
  }
  const DEL_CHUNK = 200;
  for (let i = 0; i < list.length; i += DEL_CHUNK) {
    const slice = list.slice(i, i + DEL_CHUNK);
    await tx(['cards', 'blobs'], 'readwrite', (t) => {
      const cs = t.objectStore('cards');
      const bs = t.objectStore('blobs');
      for (const id of slice) {
        cs.delete(id);
        bs.delete(id);
        bs.delete(`thumb:${id}`);
      }
    }, { relaxed: true });
  }
  if (extNames.length) {
    let idx = 0;
    const workers = Math.min(extNames.length, 8);
    await Promise.all(Array.from({ length: workers }, async () => {
      while (idx < extNames.length) await removeExternal(extNames[idx++]);
    }));
  }
  if (gdIds.length && cloudAdapter?.isConnected?.() && cloudAdapter?.remove) {
    let idx = 0;
    const workers = Math.min(gdIds.length, 4);
    await Promise.all(Array.from({ length: workers }, async () => {
      while (idx < gdIds.length) await cloudAdapter.remove(gdIds[idx++]);
    }));
  }
  if (list.length) scheduleAutoSnapshot();
}

/** 统计文件分布：浏览器内 / 文件夹内 / Google Drive 云端 */
export async function storageStats() {
  const recs = await getAll('blobs');
  const s = { idbCount: 0, idbBytes: 0, extCount: 0, extBytes: 0, gdCount: 0, gdBytes: 0 };
  for (const r of recs) {
    if (String(r.id).startsWith('thumb:')) continue;
    if (r.gdriveId) { s.gdCount++; s.gdBytes += r.size || 0; }
    else if (r.ext) { s.extCount++; s.extBytes += r.size || 0; }
    else { s.idbCount++; s.idbBytes += r.size || r.data?.size || 0; }
  }
  return s;
}

/** 把本机浏览器/文件夹里现有的未上传文件迁移到 Google Drive 云端（跳过已上云的） */
export async function migrateToCloud(onProgress) {
  if (!cloudAdapter?.isConnected?.() || !cloudAdapter?.upload) {
    throw Object.assign(new Error('请先连接 Google Drive'), { code: 'NEED_AUTH' });
  }
  const cards = new Map((await getAll('cards')).map((c) => [c.id, c]));
  const all = (await getAll('blobs')).filter((r) => !String(r.id).startsWith('thumb:') && !r.gdriveId);
  let done = 0, moved = 0, bytes = 0, skipped = 0;
  for (const rec of all) {
    let blob = null;
    try {
      blob = rec.ext ? await readExternal(rec.ext, rec.type) : rec.data;
    } catch {
      blob = null;
    }
    if (!blob) { skipped++; onProgress?.(++done, all.length); continue; }
    const name = cards.get(rec.id)?.name || rec.name || rec.id;
    const uploaded = await cloudAdapter.upload({ name, blob, mime: rec.type || blob.type });
    await put('blobs', { id: rec.id, gdriveId: uploaded.id, name, type: rec.type || blob.type, size: blob.size });
    moved++;
    bytes += blob.size;
    onProgress?.(++done, all.length);
  }
  if (moved) await flushAutoSnapshot();
  return { moved, bytes, skipped, total: all.length };
}
/** 把浏览器里的文件逐个迁移到文件夹：写入并核对大小后，才从浏览器删除 */
export async function migrateToFolder(onProgress) {
  const cards = new Map((await getAll('cards')).map((c) => [c.id, c]));
  const keys = (await tx(['blobs'], 'readonly', (t) => wrap(t.objectStore('blobs').getAllKeys()))).filter((k) => !String(k).startsWith('thumb:'));
  let done = 0, moved = 0, bytes = 0;
  for (const id of keys) {
    const rec = await getRec(id);
    if (rec && !rec.ext && rec.data) {
      const fname = await writeExternal(id, cards.get(id)?.name || id, rec.data);
      await put('blobs', { id, ext: fname, type: rec.type || rec.data.type, size: rec.data.size });
      moved++; bytes += rec.data.size;
    }
    onProgress?.(++done, keys.length);
  }
  return { moved, bytes };
}
/** 反向：把文件夹里的文件搬回浏览器（停止使用文件夹时） */
export async function migrateToBrowser(onProgress) {
  const keys = (await tx(['blobs'], 'readonly', (t) => wrap(t.objectStore('blobs').getAllKeys()))).filter((k) => !String(k).startsWith('thumb:'));
  let done = 0, moved = 0;
  for (const id of keys) {
    const rec = await getRec(id);
    if (rec?.ext) {
      const f = await readExternal(rec.ext, rec.type);
      const data = new Blob([await f.arrayBuffer()], { type: rec.type || f.type });
      await put('blobs', { id, data, type: data.type, size: data.size });
      const check = await getRec(id);
      if (!check?.data || check.data.size !== f.size) throw new Error('搬回浏览器后校验失败，已停止，文件夹里的原文件保留');
      await removeExternal(rec.ext);
      moved++;
    }
    onProgress?.(++done, keys.length);
  }
  return { moved };
}
// 缩略图与原文件分开存（id 前缀 thumb:），不进备份，可随时重新生成
export const putThumb = (id, blob) => put('blobs', { id: `thumb:${id}`, data: blob, type: blob.type, size: blob.size });
export const getThumb = (id) => getBlob(`thumb:${id}`);

export async function getMeta(key, fallback = null) {
  const rec = await tx(['meta'], 'readonly', (t) => wrap(t.objectStore('meta').get(key)));
  return rec ? rec.value : fallback;
}
export const setMeta = (key, value) => {
  if (key === 'storageMode') modeCache = undefined;
  return put('meta', { key, value }).then((r) => {
    if (key === 'categories' || key === 'workCategories') scheduleAutoSnapshot();
    return r;
  });
};

export async function loadSnapshot() {
  return tx(['columns', 'cards', 'meta'], 'readonly', (t) => {
    const m = t.objectStore('meta');
    return Promise.all([
      wrap(t.objectStore('columns').getAll()),
      wrap(t.objectStore('cards').getAll()),
      wrap(m.get('categories')).then((r) => (r ? r.value : [])),
      wrap(m.get('workCategories')).then((r) => (r ? r.value : [])),
    ]).then(([areas, cards, cats, workCats]) => ({ areas, cards, cats, workCats }));
  });
}

// ---------- 备份文件格式 (.wbk) ----------
// [ "WBK1" 4字节 ][ 清单长度 uint32 LE ][ 清单 JSON (UTF-8) ][ 文件内容依次拼接 ]
const MAGIC = 'WBK1';

export async function exportBackup(onProgress) {
  const [columns, cards, metaCats, metaWorkCats] = await Promise.all([
    getAll('columns'),
    getAll('cards'),
    getMeta('categories', []),
    getMeta('workCategories', []),
  ]);
  const fileCards = cards.filter((c) => c.kind === 'file');
  const blobs = await getBlobsBatch(fileCards.map((c) => c.id), { onProgress });
  const parts = [];
  const files = [];
  let offset = 0, missing = 0;
  for (const c of fileCards) {
    const b = blobs.get(c.id);
    if (!b) { missing++; continue; }
    files.push({ id: c.id, offset, size: b.size, type: b.type });
    parts.push(b);
    offset += b.size;
  }
  // 分类列表（含空分类）也一起备份
  const meta = { categories: metaCats, workCategories: metaWorkCats };
  const manifest = { app: 'personal-workbench', version: 1, exportedAt: Date.now(), columns, cards, files, meta };
  const json = new TextEncoder().encode(JSON.stringify(manifest));
  const head = new Uint8Array(8);
  head.set(new TextEncoder().encode(MAGIC), 0);
  new DataView(head.buffer).setUint32(4, json.byteLength, true);
  return { blob: new Blob([head, json, ...parts], { type: 'application/octet-stream' }), count: cards.length, fileCount: files.length, missing };
}

export async function readBackup(file) {
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if (new TextDecoder().decode(head.slice(0, 4)) !== MAGIC) throw new Error('不是有效的工作台备份文件');
  const len = new DataView(head.buffer).getUint32(4, true);
  if (len === 0 || len > 50 * 1024 * 1024 || 8 + len > file.size) {
    throw new Error('备份文件索引已损坏或超出安全大小限制');
  }
  const manifest = JSON.parse(await file.slice(8, 8 + len).text());
  if (manifest.app !== 'personal-workbench') throw new Error('备份文件来源不匹配');
  return { manifest, base: 8 + len, file };
}

export async function importBackup({ manifest, base, file }, onProgress) {
  await putMany('columns', manifest.columns || []);
  for (const key of ['categories', 'workCategories']) {
    const add = manifest.meta?.[key];
    if (Array.isArray(add) && add.length) await setMeta(key, [...new Set([...(await getMeta(key, [])), ...add])]);
  }
  const fileMap = new Map((manifest.files || []).map((f) => [f.id, f]));
  const total = (manifest.cards || []).length;
  const noteCards = [];
  const fileItems = [];
  for (const card of manifest.cards || []) {
    const f = fileMap.get(card.id);
    if (card.kind === 'file' && f) {
      const slice = file.slice(base + f.offset, base + f.offset + f.size, f.type);
      fileItems.push({ card, blob: slice });
    } else if (card.kind === 'note') {
      noteCards.push(card);
    }
  }
  let done = 0;
  const NOTE_BATCH = 1000;
  for (let i = 0; i < noteCards.length; i += NOTE_BATCH) {
    const slice = noteCards.slice(i, i + NOTE_BATCH);
    await putMany('cards', slice);
    done += slice.length;
    onProgress?.(done, total);
  }
  if (fileItems.length) {
    await addFilesBatch(fileItems, {
      onProgress: ({ done: fDone }) => onProgress?.(done + fDone, total),
    });
    done += fileItems.length;
  }
  return done;
}
