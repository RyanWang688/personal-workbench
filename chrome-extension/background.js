const DEFAULT_WORKBENCH_URL = 'https://ryanwang688.github.io/personal-workbench/';

function encodeQuickNotePayload({ title = '', body = '', tags = [], sourceUrl = '', sourceTitle = '' } = {}) {
  const bytes = new TextEncoder().encode(JSON.stringify({ title, body, tags, sourceUrl, sourceTitle }));
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function openOrReuseWorkbench(baseUrl, hash) {
  const cleanBase = (baseUrl || DEFAULT_WORKBENCH_URL).replace(/#.*$/, '');
  const originPrefix = cleanBase.replace(/\?.*$/, '');
  const tabs = await chrome.tabs.query({});
  const existing = tabs.find((t) => t.url && t.url.startsWith(originPrefix));
  if (existing?.id != null) {
    const baseNoHash = existing.url.split('#')[0];
    await chrome.tabs.update(existing.id, { active: true, url: `${baseNoHash}${hash}` });
    if (existing.windowId != null) await chrome.windows.update(existing.windowId, { focused: true });
    return { reused: true };
  }
  await chrome.tabs.create({ url: `${cleanBase}${hash}` });
  return { reused: false };
}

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

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'OPEN_WORKBENCH') {
    openOrReuseWorkbench(msg.baseUrl, msg.hash || '#qn=new').then(sendResponse);
    return true;
  }
});
