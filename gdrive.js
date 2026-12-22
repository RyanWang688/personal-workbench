// Google Drive 直连云端存储层（免后端、免绑卡，使用个人 Google Drive 15 GB 免费空间）
// 仅申请最小权限 scope: drive.file（只能读写方寸自己创建的「方寸工作台」目录与文件）。

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const DEFAULT_HINT_EMAIL = 'wangyue9476@gmail.com';
export const FOLDER_ROOT_NAME = '方寸工作台';
export const FOLDER_FILES_NAME = '工作台文件';
export const STATE_FILE_NAME = 'fangcun-state.json';

const API_BASE = 'https://www.googleapis.com/drive/v3';
const UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const GIS_SRC = 'https://accounts.google.com/gsi/client';
const MULTIPART_LIMIT = 5 * 1024 * 1024; // <= 5 MB 走 multipart，> 5 MB 走断点续传

const TOKEN_STORE_KEY = 'wb:gdToken';
let gisLoadPromise = null;
let cachedToken = null;
let cachedTokenExp = 0;

function loadStoredToken() {
  if (cachedToken) return;
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(TOKEN_STORE_KEY) : null;
    if (!raw) return;
    const rec = JSON.parse(raw);
    if (rec?.token && Number(rec.exp) > Date.now() + 30_000) {
      cachedToken = rec.token;
      cachedTokenExp = Number(rec.exp);
    } else if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(TOKEN_STORE_KEY);
    }
  } catch {}
}

function saveStoredToken(token, exp) {
  cachedToken = token;
  cachedTokenExp = exp;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(TOKEN_STORE_KEY, JSON.stringify({ token, exp }));
    }
  } catch {}
}

function dropStoredToken() {
  cachedToken = null;
  cachedTokenExp = 0;
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(TOKEN_STORE_KEY);
  } catch {}
}

export function escapeDriveQueryValue(str = '') {
  return String(str).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function normalizeClientId(raw = '') {
  return String(raw || '').trim();
}

export function parseAboutResponse(json = {}) {
  const user = json?.user || {};
  const q = json?.storageQuota || {};
  return {
    email: user.emailAddress || '',
    displayName: user.displayName || '',
    usageBytes: Number(q.usage) || 0,
    limitBytes: Number(q.limit) || 0,
  };
}

export function buildMultipartBody({ metadata, content, contentType = 'application/json; charset=UTF-8', boundary = 'fangcun_gd_boundary' }) {
  const metaPart = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`;
  const mediaHead = `--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`;
  const tail = `\r\n--${boundary}--`;
  return {
    contentType: `multipart/related; boundary=${boundary}`,
    blob: new Blob([metaPart, mediaHead, content, tail], { type: `multipart/related; boundary=${boundary}` }),
  };
}

export function hasValidToken() {
  loadStoredToken();
  return Boolean(cachedToken && Date.now() < cachedTokenExp - 30_000);
}

export function getTokenRemainingMs() {
  loadStoredToken();
  return cachedToken ? Math.max(0, cachedTokenExp - Date.now()) : 0;
}

export function getCachedToken() {
  return hasValidToken() ? cachedToken : null;
}

export function clearToken() {
  if (cachedToken && typeof window !== 'undefined' && window.google?.accounts?.oauth2?.revoke) {
    try { window.google.accounts.oauth2.revoke(cachedToken, () => {}); } catch {}
  }
  dropStoredToken();
}

export function loadGisScript() {
  if (typeof window === 'undefined') return Promise.reject(new Error('仅支持浏览器环境'));
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gisLoadPromise) return gisLoadPromise;
  gisLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_SRC}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('加载 Google 登录组件失败')), { once: true });
      return;
    }
    const s = document.createElement('script');
    s.src = GIS_SRC;
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('无法加载 Google 登录组件，请检查网络'));
    };
    document.head.appendChild(s);
  });
  return gisLoadPromise;
}

export async function requestAccessToken({ clientId, hintEmail = DEFAULT_HINT_EMAIL, prompt = '' } = {}) {
  const cid = normalizeClientId(clientId);
  if (!cid) throw new Error('请先填写 Google OAuth Client ID');
  await loadGisScript();
  return new Promise((resolve, reject) => {
    const tc = window.google.accounts.oauth2.initTokenClient({
      client_id: cid,
      scope: DRIVE_SCOPE,
      hint: hintEmail || undefined,
      callback: (resp) => {
        if (resp?.error) {
          return reject(new Error(resp.error_description || resp.error));
        }
        if (!resp?.access_token) {
          return reject(new Error('未获取到 Google 授权令牌'));
        }
        const expiresIn = Math.max(60, Number(resp.expires_in) || 3500);
        saveStoredToken(resp.access_token, Date.now() + expiresIn * 1000);
        resolve({ accessToken: cachedToken, expiresAt: cachedTokenExp });
      },
      error_callback: (err) => {
        reject(new Error(err?.message || err?.type || 'Google 授权已取消或失败'));
      },
    });
    tc.requestAccessToken(prompt ? { prompt } : {});
  });
}

async function driveFetch(url, token, options = {}) {
  const headers = { ...(options.headers || {}), Authorization: `Bearer ${token}` };
  const res = await fetch(url, { ...options, headers });
  if (res.status === 401) {
    dropStoredToken();
    const err = new Error('Google Drive 授权已过期，请重新点击授权');
    err.code = 'NEED_AUTH';
    throw err;
  }
  if (!res.ok) {
    let msg = `Google Drive 请求失败 (${res.status})`;
    try {
      const body = await res.json();
      if (body?.error?.message) msg = body.error.message;
    } catch {}
    throw new Error(msg);
  }
  return res;
}

export async function getAbout(token) {
  const res = await driveFetch(`${API_BASE}/about?fields=user(emailAddress,displayName),storageQuota(usage,limit)`, token);
  return parseAboutResponse(await res.json());
}

async function findFolder(token, name, parentId = null) {
  const parts = [
    `mimeType = 'application/vnd.google-apps.folder'`,
    `name = '${escapeDriveQueryValue(name)}'`,
    'trashed = false',
  ];
  if (parentId) parts.push(`'${escapeDriveQueryValue(parentId)}' in parents`);
  const q = encodeURIComponent(parts.join(' and '));
  const res = await driveFetch(`${API_BASE}/files?q=${q}&fields=files(id,name)&pageSize=5`, token);
  const data = await res.json();
  return data?.files?.[0] || null;
}

async function createFolder(token, name, parentId = null) {
  const meta = {
    name,
    mimeType: 'application/vnd.google-apps.folder',
    ...(parentId ? { parents: [parentId] } : {}),
  };
  const res = await driveFetch(`${API_BASE}/files?fields=id,name`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify(meta),
  });
  return res.json();
}

export async function ensureWorkspaceFolders(token) {
  let root = await findFolder(token, FOLDER_ROOT_NAME, 'root');
  if (!root) root = await createFolder(token, FOLDER_ROOT_NAME, 'root');
  let files = await findFolder(token, FOLDER_FILES_NAME, root.id);
  if (!files) files = await createFolder(token, FOLDER_FILES_NAME, root.id);
  return { rootId: root.id, filesId: files.id };
}

export async function findStateFile(token, rootId) {
  const q = encodeURIComponent(`name = '${escapeDriveQueryValue(STATE_FILE_NAME)}' and '${escapeDriveQueryValue(rootId)}' in parents and trashed = false`);
  const res = await driveFetch(`${API_BASE}/files?q=${q}&fields=files(id,name,size,modifiedTime)&pageSize=5`, token);
  const data = await res.json();
  return data?.files?.[0] || null;
}

export async function readStateFile(token, rootId) {
  const hit = await findStateFile(token, rootId);
  if (!hit) return null;
  const res = await driveFetch(`${API_BASE}/files/${encodeURIComponent(hit.id)}?alt=media`, token);
  const text = await res.text();
  const data = JSON.parse(text);
  if (data?.app !== 'personal-workbench' || !Array.isArray(data.columns) || !Array.isArray(data.cards)) return null;
  return { fileId: hit.id, data, bytes: new Blob([text]).size };
}

export async function writeStateFile(token, rootId, existingFileId, payload) {
  const json = JSON.stringify(payload);
  const bytes = new Blob([json]).size;
  if (existingFileId) {
    const res = await driveFetch(`${UPLOAD_BASE}/files/${encodeURIComponent(existingFileId)}?uploadType=media&fields=id,size,modifiedTime`, token, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: json,
    });
    const out = await res.json();
    return { fileId: out.id || existingFileId, bytes };
  }
  const { contentType, blob } = buildMultipartBody({
    metadata: { name: STATE_FILE_NAME, parents: [rootId], mimeType: 'application/json' },
    content: json,
    contentType: 'application/json; charset=UTF-8',
  });
  const res = await driveFetch(`${UPLOAD_BASE}/files?uploadType=multipart&fields=id,size,modifiedTime`, token, {
    method: 'POST',
    headers: { 'Content-Type': contentType },
    body: blob,
  });
  const out = await res.json();
  return { fileId: out.id, bytes };
}

export async function uploadBinaryFile(token, filesFolderId, { name, blob, mime = '' }) {
  const contentType = mime || blob?.type || 'application/octet-stream';
  const safeName = String(name || '文件').slice(0, 180);
  if ((blob?.size || 0) <= MULTIPART_LIMIT) {
    const { contentType: mpType, blob: mpBlob } = buildMultipartBody({
      metadata: { name: safeName, parents: [filesFolderId], mimeType: contentType },
      content: blob,
      contentType,
    });
    const res = await driveFetch(`${UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,size,mimeType`, token, {
      method: 'POST',
      headers: { 'Content-Type': mpType },
      body: mpBlob,
    });
    return res.json();
  }

  // 大文件（> 5 MB，如视频/大 PDF）使用 resumable upload
  const initRes = await driveFetch(`${UPLOAD_BASE}/files?uploadType=resumable&fields=id,name,size,mimeType`, token, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': contentType,
      'X-Upload-Content-Length': String(blob.size),
    },
    body: JSON.stringify({ name: safeName, parents: [filesFolderId], mimeType: contentType }),
  });
  const uploadUrl = initRes.headers.get('Location');
  if (!uploadUrl) throw new Error('未能创建 Google Drive 上传会话');
  const putRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': contentType },
    body: blob,
  });
  if (!putRes.ok) throw new Error(`上传大文件失败 (${putRes.status})`);
  return putRes.json();
}

export async function downloadBinaryFile(token, fileId, mime = '', name = '文件') {
  const res = await driveFetch(`${API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`, token);
  const blob = await res.blob();
  const type = mime || blob.type || 'application/octet-stream';
  return new File([blob], name, { type });
}

export async function deleteDriveFile(token, fileId) {
  if (!fileId) return;
  try {
    await driveFetch(`${API_BASE}/files/${encodeURIComponent(fileId)}`, token, { method: 'DELETE' });
  } catch {}
}

export async function listDriveFiles(token, filesFolderId) {
  const out = [];
  let pageToken = '';
  const q = encodeURIComponent(`'${escapeDriveQueryValue(filesFolderId)}' in parents and trashed = false`);
  do {
    const url = `${API_BASE}/files?q=${q}&fields=nextPageToken,files(id,name,size,mimeType,modifiedTime)&pageSize=200${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
    const res = await driveFetch(url, token);
    const data = await res.json();
    if (Array.isArray(data.files)) out.push(...data.files);
    pageToken = data.nextPageToken || '';
  } while (pageToken);
  return out;
}
