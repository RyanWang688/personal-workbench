// 方寸持久化多人协作层（Firebase Auth + Cloud Firestore Spark 免费计划）
// 所有看板进展、笔记、画布、文件索引与动态记录永久保存在 Firestore，房主离线时成员仍可查看与编辑。

export const DEFAULT_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCBMGoEqS9q0SusvszyHl8VAQWfoiJL9VI',
  authDomain: 'fangcun-drive.firebaseapp.com',
  projectId: 'fangcun-drive',
  storageBucket: 'fangcun-drive.firebasestorage.app',
  messagingSenderId: '1081072201661',
  appId: '1:1081072201661:web:732134d1c4e3cedfaa2cd4',
};

const FIREBASE_CDN = 'https://www.gstatic.com/firebasejs/11.1.0';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

let fbApp = null;
let fbAuth = null;
let fbDb = null;
let sdk = null;
let currentUser = null;
let authUnsub = null;
let wsUnsubs = [];

export function generateInviteCode(len = 16) {
  const bytes = new Uint8Array(len);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < len; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = '';
  for (let i = 0; i < len; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

export function parseJoinCodeFromSearch(search = '') {
  try {
    const code = new URLSearchParams(search || '').get('join') || '';
    const clean = code.trim();
    return /^[A-Za-z0-9_-]{8,64}$/.test(clean) ? clean : '';
  } catch {
    return '';
  }
}

export function validateFirebaseConfig(raw) {
  if (!raw || typeof raw !== 'object') return { ok: false, error: '配置格式无效' };
  const apiKey = String(raw.apiKey || '').trim();
  const projectId = String(raw.projectId || '').trim();
  const authDomain = String(raw.authDomain || (projectId ? `${projectId}.firebaseapp.com` : '')).trim();
  const appId = String(raw.appId || '').trim();
  if (!apiKey || !projectId) {
    return { ok: false, error: '请至少填写 apiKey 和 projectId' };
  }
  return {
    ok: true,
    config: {
      apiKey,
      authDomain,
      projectId,
      ...(raw.storageBucket ? { storageBucket: String(raw.storageBucket).trim() } : {}),
      ...(raw.messagingSenderId ? { messagingSenderId: String(raw.messagingSenderId).trim() } : {}),
      ...(appId ? { appId } : {}),
    },
  };
}

export function buildInviteUrl(inviteCode, origin = '', pathname = '') {
  const o = origin || (typeof location !== 'undefined' ? location.origin : '');
  const p = pathname || (typeof location !== 'undefined' ? location.pathname : '/');
  return `${o}${p}?join=${encodeURIComponent(inviteCode)}`;
}

export function serializeSharedItem({ id, kind, title = '', data = null, updatedBy = '', updatedByName = '', deleted = false }) {
  const strData = data == null ? '' : (typeof data === 'string' ? data : JSON.stringify(data));
  if (strData.length > 490_000) {
    throw new Error(`「${title || id}」内容过大，超过单个云端条目限制`);
  }
  return {
    id: String(id),
    kind: String(kind || 'card').slice(0, 40),
    title: String(title || '').slice(0, 200),
    data: strData,
    updatedAt: Date.now(),
    updatedBy: String(updatedBy || ''),
    updatedByName: String(updatedByName || '').slice(0, 100),
    deleted: Boolean(deleted),
  };
}

export function parseSharedItem(docData) {
  if (!docData) return null;
  let parsed = null;
  if (typeof docData.data === 'string' && docData.data) {
    try { parsed = JSON.parse(docData.data); } catch { parsed = docData.data; }
  } else if (docData.data && typeof docData.data === 'object') {
    parsed = docData.data;
  }
  return { ...docData, parsedData: parsed };
}

/**
 * 轻量高速字符串指纹（双路 FNV-1a 32-bit 组合为 16 位十六进制），
 * 用于识别共享条目内容是否真的发生变化，避免无意义的重复云端写入。
 */
export function fastHash(str = '') {
  const s = String(str);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function hashSharedPayload(kind, title = '', data = null) {
  const strData = data == null ? '' : (typeof data === 'string' ? data : JSON.stringify(data));
  return fastHash(`${kind}\x00${title}\x00${strData}`);
}

/**
 * 计算单项隔离共享（看板 / 项目区 / 画板）的增量同步与删除墓碑计划：
 * - upserts: 仅包含新增或内容指纹（hash）发生变化的 col_* / card_* 条目（传入 knownHashes 时跳过未变条目，省下 99% Firestore 写入配额）
 * - tombstones: 曾存在于云端或上次已知集合、如今被移出或删除的 col_* / card_* 条目
 * - nextHashes: 最新一轮的 Map<itemId, hash>，供下次增量 diff 复用
 */
export function computeScopedSyncPlan({ cols = [], cards = [], knownIds = null, knownHashes = null, remoteItems = null } = {}) {
  const upserts = [];
  const presentIds = new Set();
  const nextHashes = new Map();
  let skippedUnchanged = 0;

  const pushCandidate = (id, kind, title, data) => {
    if (presentIds.has(id)) return;
    presentIds.add(id);
    const strData = data == null ? '' : (typeof data === 'string' ? data : JSON.stringify(data));
    const h = fastHash(`${kind}\x00${title}\x00${strData}`);
    nextHashes.set(id, h);
    if (knownHashes && knownHashes.get(id) === h) {
      skippedUnchanged++;
      return;
    }
    upserts.push({
      id,
      kind,
      title,
      data: strData,
      deleted: false,
    });
  };

  for (const col of cols) {
    if (!col?.id) continue;
    pushCandidate(`col_${col.id}`, 'column-rec', col.title || col.kind || '区域', col);
  }
  for (const card of cards) {
    if (!card?.id) continue;
    pushCandidate(`card_${card.id}`, 'card-rec', card.name || card.title || '卡片', card);
  }

  const baseline = new Set();
  if (knownHashes) {
    for (const id of knownHashes.keys()) {
      if (typeof id === 'string' && id && id !== '__meta__') baseline.add(id);
    }
  }
  if (knownIds) {
    for (const id of knownIds) {
      if (typeof id === 'string' && id && id !== '__meta__') baseline.add(id);
    }
  }
  if (Array.isArray(remoteItems)) {
    for (const it of remoteItems) {
      if (it && !it.deleted && typeof it.id === 'string' && it.id !== '__meta__') {
        baseline.add(it.id);
      }
    }
  }
  const tombstones = [];
  for (const oldId of baseline) {
    if (presentIds.has(oldId)) continue;
    if (!oldId.startsWith('col_') && !oldId.startsWith('card_')) continue;
    tombstones.push({
      id: oldId,
      kind: oldId.startsWith('col_') ? 'column-rec' : 'card-rec',
      title: '',
      data: null,
      deleted: true,
    });
  }
  return { upserts, tombstones, presentIds, nextHashes, skippedUnchanged };
}

async function loadFirebaseSdk() {
  if (sdk) return sdk;
  const [appMod, authMod, fsMod] = await Promise.all([
    import(`${FIREBASE_CDN}/firebase-app.js`),
    import(`${FIREBASE_CDN}/firebase-auth.js`),
    import(`${FIREBASE_CDN}/firebase-firestore.js`),
  ]);
  sdk = { appMod, authMod, fsMod };
  return sdk;
}

export function getCurrentUser() {
  return currentUser;
}

export function isInitialized() {
  return Boolean(fbApp && fbAuth && fbDb);
}

export async function initTeam(rawConfig, { onAuthChange } = {}) {
  const v = validateFirebaseConfig(rawConfig);
  if (!v.ok) throw new Error(v.error);
  const { appMod, authMod, fsMod } = await loadFirebaseSdk();
  const appName = `fangcun-${v.config.projectId}`;
  const existing = appMod.getApps().find((a) => a.name === appName);
  fbApp = existing || appMod.initializeApp(v.config, appName);
  fbAuth = authMod.getAuth(fbApp);
  fbDb = fsMod.getFirestore(fbApp);
  if (authUnsub) authUnsub();
  authUnsub = authMod.onAuthStateChanged(fbAuth, async (user) => {
    currentUser = user || null;
    if (user) {
      try {
        await fsMod.setDoc(fsMod.doc(fbDb, 'users', user.uid), {
          uid: user.uid,
          email: user.email || '',
          displayName: (user.displayName || user.email || '协作者').slice(0, 100),
          photoURL: user.photoURL || '',
          updatedAt: Date.now(),
        }, { merge: true });
      } catch {}
    }
    onAuthChange?.(currentUser);
  });
  return { app: fbApp, auth: fbAuth, db: fbDb };
}

export async function signInWithGoogle() {
  if (!fbAuth || !sdk) throw new Error('请先配置 Firebase 项目参数');
  const provider = new sdk.authMod.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await sdk.authMod.signInWithPopup(fbAuth, provider);
  currentUser = cred.user;
  return currentUser;
}

export async function signOutTeam() {
  unsubscribeWorkspace();
  if (fbAuth && sdk) await sdk.authMod.signOut(fbAuth);
  currentUser = null;
}

export async function listMyWorkspaces() {
  if (!fbDb || !sdk || !currentUser) return [];
  const { collection, query, where, getDocs } = sdk.fsMod;
  const q = query(collection(fbDb, 'workspaces'), where('memberUids', 'array-contains', currentUser.uid));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export async function createWorkspace({ name, driveFolderUrl = '' } = {}) {
  if (!fbDb || !sdk || !currentUser) throw new Error('请先登录 Google 账号');
  const { doc, collection, setDoc } = sdk.fsMod;
  const wsRef = doc(collection(fbDb, 'workspaces'));
  const inviteCode = generateInviteCode(16);
  const now = Date.now();
  const displayName = (currentUser.displayName || currentUser.email || '拥有者').slice(0, 100);
  const wsData = {
    name: String(name || '共享工作空间').trim().slice(0, 100) || '共享工作空间',
    ownerUid: currentUser.uid,
    members: { [currentUser.uid]: 'owner' },
    memberUids: [currentUser.uid],
    memberProfiles: {
      [currentUser.uid]: {
        displayName,
        email: currentUser.email || '',
        role: 'owner',
      },
    },
    inviteCode,
    driveFolderUrl: String(driveFolderUrl || '').trim().slice(0, 500),
    createdAt: now,
    updatedAt: now,
  };
  await setDoc(wsRef, wsData);
  await setDoc(doc(fbDb, 'invites', inviteCode), {
    wsId: wsRef.id,
    workspaceName: wsData.name,
    role: 'editor',
    createdBy: currentUser.uid,
    createdAt: now,
    expiresAt: now + 30 * 86400_000,
  });
  await logActivity(wsRef.id, { kind: 'workspace', summary: `${displayName} 创建了共享空间「${wsData.name}」` });
  return { id: wsRef.id, ...wsData };
}

export async function refreshInviteCode(wsId, role = 'editor', workspaceName = '共享工作空间') {
  if (!fbDb || !sdk || !currentUser) throw new Error('请先登录 Google 账号');
  const { doc, setDoc, updateDoc } = sdk.fsMod;
  const safeRole = role === 'viewer' ? 'viewer' : 'editor';
  const code = generateInviteCode(16);
  const now = Date.now();
  await setDoc(doc(fbDb, 'invites', code), {
    wsId,
    workspaceName: String(workspaceName || '共享工作空间').slice(0, 100),
    role: safeRole,
    createdBy: currentUser.uid,
    createdAt: now,
    expiresAt: now + 30 * 86400_000,
  });
  await updateDoc(doc(fbDb, 'workspaces', wsId), { inviteCode: code, updatedAt: now });
  return code;
}

export async function joinWorkspaceByCode(code) {
  if (!fbDb || !sdk || !currentUser) throw new Error('请先登录 Google 账号');
  const clean = String(code || '').trim();
  if (!clean) throw new Error('邀请码不能为空');
  const { doc, getDoc, updateDoc, arrayUnion } = sdk.fsMod;
  const invSnap = await getDoc(doc(fbDb, 'invites', clean));
  if (!invSnap.exists()) throw new Error('邀请链接无效或已失效');
  const inv = invSnap.data();
  if (inv.expiresAt && Date.now() > inv.expiresAt) throw new Error('邀请链接已过期，请联系拥有者重新生成');
  const wsId = inv.wsId;
  const role = inv.role === 'viewer' ? 'viewer' : 'editor';
  const uid = currentUser.uid;
  const displayName = (currentUser.displayName || currentUser.email || '协作者').slice(0, 100);
  await updateDoc(doc(fbDb, 'workspaces', wsId), {
    [`members.${uid}`]: role,
    memberUids: arrayUnion(uid),
    [`memberProfiles.${uid}`]: {
      displayName,
      email: currentUser.email || '',
      role,
    },
    updatedAt: Date.now(),
  });
  if (role === 'editor') {
    await logActivity(wsId, { kind: 'member', summary: `${displayName} 加入了协作空间` }).catch(() => {});
  }
  const wsSnap = await getDoc(doc(fbDb, 'workspaces', wsId));
  return wsSnap.exists() ? { id: wsSnap.id, ...wsSnap.data() } : { id: wsId, name: inv.workspaceName || '共享工作空间' };
}

export function unsubscribeWorkspace() {
  for (const fn of wsUnsubs) {
    try { fn(); } catch {}
  }
  wsUnsubs = [];
}

export function subscribeWorkspace(wsId, { onWorkspace, onItems, onDocChanges, onActivity, onError } = {}) {
  unsubscribeWorkspace();
  if (!fbDb || !sdk || !wsId) return;
  const { doc, collection, query, orderBy, limit, onSnapshot } = sdk.fsMod;
  wsUnsubs.push(onSnapshot(doc(fbDb, 'workspaces', wsId), (snap) => {
    if (snap.exists()) onWorkspace?.({ id: snap.id, ...snap.data() });
  }, (err) => onError?.(err)));
  let firstSnap = true;
  wsUnsubs.push(onSnapshot(collection(fbDb, 'workspaces', wsId, 'items'), (snap) => {
    if (!firstSnap && onDocChanges) {
      const changes = snap.docChanges().map((ch) => ({
        type: ch.type,
        item: parseSharedItem({ id: ch.doc.id, ...ch.doc.data() }),
      })).filter((c) => c.item);
      if (changes.length) onDocChanges(changes);
      return;
    }
    firstSnap = false;
    const items = snap.docs.map((d) => parseSharedItem({ id: d.id, ...d.data() })).filter(Boolean);
    onItems?.(items);
  }, (err) => onError?.(err)));
  wsUnsubs.push(onSnapshot(query(collection(fbDb, 'workspaces', wsId, 'activity'), orderBy('createdAt', 'desc'), limit(40)), (snap) => {
    const logs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    onActivity?.(logs);
  }, (err) => onError?.(err)));
}

/**
 * 批量原子写入共享条目（每批最多 400 条，低于 Firestore 500 条硬上限），
 * 将多条变更合并为单次网络往返，大幅降低延迟并避免部分提交。
 */
export async function upsertSharedItemsBatch(wsId, payloads = [], { onProgress } = {}) {
  if (!fbDb || !sdk || !currentUser || !wsId) throw new Error('尚未连接到共享空间');
  if (!payloads.length) return { written: 0, skipped: 0 };
  const { doc, writeBatch } = sdk.fsMod;
  const CHUNK = 400;
  let written = 0;
  let skipped = 0;
  const actorUid = currentUser.uid;
  const actorName = currentUser.displayName || currentUser.email || '协作者';

  for (let i = 0; i < payloads.length; i += CHUNK) {
    const slice = payloads.slice(i, i + CHUNK);
    const batch = writeBatch(fbDb);
    let count = 0;
    for (const p of slice) {
      try {
        const item = serializeSharedItem({
          ...p,
          updatedBy: actorUid,
          updatedByName: actorName,
        });
        batch.set(doc(fbDb, 'workspaces', wsId, 'items', item.id), item);
        count++;
      } catch (err) {
        skipped++;
        console.warn('skip oversized/failed batch item', p?.id, err);
      }
    }
    if (count > 0) {
      await batch.commit();
      written += count;
    }
    onProgress?.(written + skipped, payloads.length);
  }
  return { written, skipped };
}

export async function fetchSharedItems(wsId) {
  if (!fbDb || !sdk || !wsId) return [];
  const { collection, getDocs } = sdk.fsMod;
  const snap = await getDocs(collection(fbDb, 'workspaces', wsId, 'items'));
  return snap.docs.map((d) => parseSharedItem({ id: d.id, ...d.data() })).filter(Boolean);
}

export async function upsertSharedItem(wsId, payload) {
  if (!fbDb || !sdk || !currentUser || !wsId) throw new Error('尚未连接到共享空间');
  const { doc, setDoc } = sdk.fsMod;
  const item = serializeSharedItem({
    ...payload,
    updatedBy: currentUser.uid,
    updatedByName: currentUser.displayName || currentUser.email || '协作者',
  });
  await setDoc(doc(fbDb, 'workspaces', wsId, 'items', item.id), item);
  return item;
}

export async function deleteSharedItem(wsId, itemId) {
  if (!fbDb || !sdk || !currentUser || !wsId) return;
  const { doc, deleteDoc } = sdk.fsMod;
  await deleteDoc(doc(fbDb, 'workspaces', wsId, 'items', String(itemId)));
}

export async function logActivity(wsId, { kind = 'update', summary = '', targetId = '' } = {}) {
  if (!fbDb || !sdk || !currentUser || !wsId) return;
  const cleanSummary = String(summary || '').trim().slice(0, 300);
  if (!cleanSummary) return;
  const { doc, collection, setDoc } = sdk.fsMod;
  const ref = doc(collection(fbDb, 'workspaces', wsId, 'activity'));
  await setDoc(ref, {
    kind: String(kind || 'update').slice(0, 40),
    summary: cleanSummary,
    actorUid: currentUser.uid,
    actorName: (currentUser.displayName || currentUser.email || '协作者').slice(0, 100),
    ...(targetId ? { targetId: String(targetId).slice(0, 120) } : {}),
    createdAt: Date.now(),
  });
}

export async function updateWorkspaceMeta(wsId, patch = {}) {
  if (!fbDb || !sdk || !currentUser || !wsId) return;
  const { doc, updateDoc } = sdk.fsMod;
  const allowed = { updatedAt: Date.now() };
  if (typeof patch.name === 'string') allowed.name = patch.name.trim().slice(0, 100);
  if (typeof patch.driveFolderUrl === 'string') allowed.driveFolderUrl = patch.driveFolderUrl.trim().slice(0, 500);
  await updateDoc(doc(fbDb, 'workspaces', wsId), allowed);
}
