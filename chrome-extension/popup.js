const DEFAULT_WORKBENCH_URL = 'https://ryanwang688.github.io/personal-workbench/';
const hasChromeStorage = typeof chrome !== 'undefined' && chrome.storage?.local;

const storageGet = async (keys) => {
  if (hasChromeStorage) return chrome.storage.local.get(keys);
  const out = {};
  for (const k of (Array.isArray(keys) ? keys : [keys])) {
    try { out[k] = JSON.parse(localStorage.getItem(`fc_ext:${k}`) || 'null'); } catch { out[k] = null; }
  }
  return out;
};

const storageSet = async (obj) => {
  if (hasChromeStorage) return chrome.storage.local.set(obj);
  for (const [k, v] of Object.entries(obj)) {
    try { localStorage.setItem(`fc_ext:${k}`, JSON.stringify(v)); } catch {}
  }
};

function encodeQuickNotePayload({ title = '', body = '', tags = [], sourceUrl = '', sourceTitle = '' } = {}) {
  const bytes = new TextEncoder().encode(JSON.stringify({
    title: String(title || '').trim(),
    body: String(body || '').replace(/\r\n?/g, '\n'),
    tags: Array.isArray(tags) ? tags : [],
    sourceUrl: String(sourceUrl || '').trim(),
    sourceTitle: String(sourceTitle || '').trim(),
  }));
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const $ = (s) => document.querySelector(s);
const noteTitle = $('#noteTitle');
const noteBody = $('#noteBody');
const noteTags = $('#noteTags');
const clipBadge = $('#clipBadge');
const statusMsg = $('#statusMsg');
const cfgPanel = $('#cfgPanel');
const baseUrlInp = $('#baseUrlInp');

let clipInfo = null;
let draftTimer = 0;

function parseTags(str = '') {
  return String(str).split(/[\s,，]+/).map((t) => t.replace(/^#+/, '').trim()).filter(Boolean);
}

function saveDraftSoon() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => {
    storageSet({
      draft: {
        title: noteTitle.value,
        body: noteBody.value,
        tags: noteTags.value,
        clipInfo,
      },
    });
  }, 150);
}

function renderRecent(list = []) {
  const box = $('#recentBox');
  const ul = $('#recentList');
  if (!list.length) { box.hidden = true; return; }
  box.hidden = false;
  ul.innerHTML = '';
  for (const item of list.slice(0, 4)) {
    const li = document.createElement('li');
    const b = document.createElement('b');
    b.textContent = item.title || '快捷笔记';
    const span = document.createElement('span');
    span.textContent = new Date(item.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    li.append(b, span);
    ul.appendChild(li);
  }
}

async function deliverHash(hash) {
  const { baseUrl } = await storageGet(['baseUrl']);
  const targetBase = (baseUrl || DEFAULT_WORKBENCH_URL).replace(/#.*$/, '');
  if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
    return chrome.runtime.sendMessage({ type: 'OPEN_WORKBENCH', baseUrl: targetBase, hash });
  }
  window.open(`${targetBase}${hash}`, '_blank', 'noopener');
  return { ok: true };
}

async function init() {
  const { baseUrl, draft, recentNotes } = await storageGet(['baseUrl', 'draft', 'recentNotes']);
  baseUrlInp.value = baseUrl || DEFAULT_WORKBENCH_URL;
  if (draft) {
    noteTitle.value = draft.title || '';
    noteBody.value = draft.body || '';
    noteTags.value = draft.tags || '';
    if (draft.clipInfo?.url) {
      clipInfo = draft.clipInfo;
      clipBadge.hidden = false;
      clipBadge.textContent = `🔗 ${clipInfo.title || clipInfo.url}`;
      $('#clipPageBtn').classList.add('on');
    }
  }
  renderRecent(recentNotes || []);
  noteBody.focus();
}

$('#cfgBtn').addEventListener('click', () => {
  cfgPanel.hidden = !cfgPanel.hidden;
  $('#cfgBtn').setAttribute('aria-expanded', String(!cfgPanel.hidden));
});

$('#saveCfgBtn').addEventListener('click', async () => {
  const val = baseUrlInp.value.trim() || DEFAULT_WORKBENCH_URL;
  await storageSet({ baseUrl: val });
  cfgPanel.hidden = true;
  statusMsg.textContent = '工作台地址已保存 ✓';
  statusMsg.classList.add('ok');
});

$('#openBoardBtn').addEventListener('click', () => deliverHash('#qn=new'));

document.querySelectorAll('[data-ins]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const snippet = btn.dataset.ins;
    const start = noteBody.selectionStart ?? noteBody.value.length;
    const end = noteBody.selectionEnd ?? start;
    const needNewline = start > 0 && noteBody.value[start - 1] !== '\n' && !snippet.startsWith('\n');
    const insert = (needNewline ? '\n' : '') + snippet;
    noteBody.setRangeText(insert, start, end, 'end');
    noteBody.focus();
    saveDraftSoon();
  });
});

$('#clipPageBtn').addEventListener('click', async () => {
  if (clipInfo) {
    clipInfo = null;
    clipBadge.hidden = true;
    $('#clipPageBtn').classList.remove('on');
    saveDraftSoon();
    return;
  }
  if (typeof chrome !== 'undefined' && chrome.tabs?.query) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.url && /^https?:/i.test(tab.url)) {
      clipInfo = { title: tab.title || tab.url, url: tab.url };
      if (!noteTitle.value.trim() && tab.title) noteTitle.value = tab.title.slice(0, 80);
      clipBadge.hidden = false;
      clipBadge.textContent = `🔗 ${clipInfo.title}`;
      $('#clipPageBtn').classList.add('on');
      saveDraftSoon();
    }
  } else {
    clipInfo = { title: document.title, url: location.href };
    clipBadge.hidden = false;
    clipBadge.textContent = `🔗 ${clipInfo.title}`;
    $('#clipPageBtn').classList.add('on');
    saveDraftSoon();
  }
});

async function submitQuickNote() {
  const title = noteTitle.value.trim();
  const body = noteBody.value.trim();
  if (!title && !body && !clipInfo) {
    noteBody.focus();
    statusMsg.textContent = '请先写点内容再保存';
    return;
  }
  const tags = parseTags(noteTags.value);
  const encoded = encodeQuickNotePayload({
    title: title || (body.split('\n')[0].replace(/^[#>*\-\[\]x\s]+/, '').slice(0, 40) || '快捷笔记'),
    body,
    tags,
    sourceUrl: clipInfo?.url || '',
    sourceTitle: clipInfo?.title || '',
  });
  await deliverHash(`#qn=${encoded}`);

  const { recentNotes = [] } = await storageGet(['recentNotes']);
  const nextRecent = [{ title: title || '快捷笔记', at: Date.now() }, ...recentNotes].slice(0, 6);
  await storageSet({ draft: null, recentNotes: nextRecent });
  renderRecent(nextRecent);

  noteTitle.value = '';
  noteBody.value = '';
  noteTags.value = '';
  clipInfo = null;
  clipBadge.hidden = true;
  $('#clipPageBtn').classList.remove('on');
  statusMsg.textContent = '已同步到方寸 ✓';
  statusMsg.classList.add('ok');
}

$('#saveNoteBtn').addEventListener('click', submitQuickNote);
$('#clearBtn').addEventListener('click', async () => {
  noteTitle.value = '';
  noteBody.value = '';
  noteTags.value = '';
  clipInfo = null;
  clipBadge.hidden = true;
  $('#clipPageBtn').classList.remove('on');
  await storageSet({ draft: null });
  statusMsg.textContent = '草稿已清空';
  statusMsg.classList.remove('ok');
  noteBody.focus();
});

[noteTitle, noteBody, noteTags].forEach((el) => el.addEventListener('input', () => {
  statusMsg.textContent = '草稿自动保存';
  statusMsg.classList.remove('ok');
  saveDraftSoon();
}));

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    submitQuickNote();
  }
});

init();
