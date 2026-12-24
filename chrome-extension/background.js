const DEFAULT_WORKBENCH_URL = 'https://ryanwang688.github.io/personal-workbench/';
let floatWindowId = null;

function normalizeWorkbenchUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return DEFAULT_WORKBENCH_URL;
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return DEFAULT_WORKBENCH_URL;
    return `${u.origin}${u.pathname}${u.search}`;
  } catch {
    return DEFAULT_WORKBENCH_URL;
  }
}

function encodeQuickNotePayload({ title = '', body = '', tags = [], sourceUrl = '', sourceTitle = '', appendTo = '' } = {}) {
  const bytes = new TextEncoder().encode(JSON.stringify({ title, body, tags, sourceUrl, sourceTitle, appendTo }));
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function openOrReuseWorkbench(baseUrl, hash = '') {
  const cleanBase = normalizeWorkbenchUrl(baseUrl);
  const target = new URL(cleanBase);
  const tabs = await chrome.tabs.query({});
  const existing = tabs.find((t) => {
    if (!t.url) return false;
    try {
      const u = new URL(t.url);
      return u.origin === target.origin && u.pathname.startsWith(target.pathname);
    } catch { return false; }
  });
  if (existing?.id != null) {
    const baseNoHash = existing.url.split('#')[0];
    if (hash) await chrome.tabs.update(existing.id, { active: true, url: `${baseNoHash}${hash}` });
    else await chrome.tabs.update(existing.id, { active: true });
    if (existing.windowId != null) await chrome.windows.update(existing.windowId, { focused: true });
    return { reused: true };
  }
  await chrome.tabs.create({ url: `${cleanBase}${hash}` });
  return { reused: false };
}

async function toggleFloatWindow(baseUrl) {
  const cleanBase = normalizeWorkbenchUrl(baseUrl).replace(/\?.*$/, '');
  if (floatWindowId != null) {
    try {
      await chrome.windows.get(floatWindowId);
      await chrome.windows.remove(floatWindowId);
      floatWindowId = null;
      return { open: false };
    } catch {
      floatWindowId = null;
    }
  }
  const { quickWinSize } = await chrome.storage.local.get(['quickWinSize']);
  const [rawW, rawH] = String(quickWinSize || '320x400').split('x').map(Number);
  const width = Number.isFinite(rawW) && rawW >= 240 ? rawW : 320;
  const height = Number.isFinite(rawH) && rawH >= 200 ? rawH : 400;
  const win = await chrome.windows.create({
    url: `${cleanBase}?mode=quicknote`,
    type: 'popup',
    width,
    height,
  });
  floatWindowId = win?.id ?? null;
  return { open: true };
}

chrome.windows.onRemoved.addListener((id) => {
  if (id === floatWindowId) floatWindowId = null;
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'fc-clip-selection',
      title: '收集选中内容到方寸笔记',
      contexts: ['selection'],
    });
    chrome.contextMenus.create({
      id: 'fc-clip-page',
      title: '收藏当前网页到方寸笔记',
      contexts: ['page'],
    });
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const { baseUrl } = await chrome.storage.local.get(['baseUrl']);
  const encoded = encodeQuickNotePayload({
    title: (tab?.title || '网页摘录').slice(0, 80),
    body: info.selectionText ? `> ${info.selectionText.replace(/\n/g, '\n> ')}` : '',
    tags: ['网页剪藏'],
    sourceUrl: tab?.url || '',
    sourceTitle: tab?.title || '',
  });
  await openOrReuseWorkbench(baseUrl || DEFAULT_WORKBENCH_URL, `#qn=${encoded}`);
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender?.id && sender.id !== chrome.runtime.id) return;
  if (msg?.type === 'OPEN_WORKBENCH') {
    const safeHash = typeof msg.hash === 'string' && msg.hash.startsWith('#') ? msg.hash : '';
    openOrReuseWorkbench(msg.baseUrl, safeHash).then(sendResponse);
    return true;
  }
  if (msg?.type === 'TOGGLE_FLOAT_WINDOW') {
    toggleFloatWindow(msg.baseUrl).then(sendResponse);
    return true;
  }
});
