import * as nc from './notes-core.js?v=3';

const PAGE_BATCH = 80;
const BLOCK_BATCH = 120;

const QN_ICONS = {
  sidebar: '<svg class="qn-ico" viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="2"/><path d="M6 2.5v11"/></svg>',
  plus: '<svg class="qn-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3.2v9.6M3.2 8h9.6"/></svg>',
  expand: '<svg class="qn-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M9.5 2.5h4v4M13.5 2.5 9 7M6.5 13.5h-4v-4M2.5 13.5 7 9"/></svg>',
  min: '<svg class="qn-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5h9"/></svg>',
  close: '<svg class="qn-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>',
  chevron: '<svg class="qn-chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 6.2 8 9.8l3.5-3.6"/></svg>',
  grip: '<svg class="qn-grip-ico" viewBox="0 0 10 16" aria-hidden="true"><circle cx="3" cy="4" r="1"/><circle cx="7" cy="4" r="1"/><circle cx="3" cy="8" r="1"/><circle cx="7" cy="8" r="1"/><circle cx="3" cy="12" r="1"/><circle cx="7" cy="12" r="1"/></svg>',
  todo: '<svg class="qn-ico qn-todo-ico" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="2.5" width="11" height="11" rx="2.6"/><path d="M5.4 8.2 7.2 10l3.4-3.8"/></svg>',
  resize: '<svg class="qn-resize-ico" viewBox="0 0 12 12" aria-hidden="true"><path d="M10.5 4.5 4.5 10.5M10.5 8 8 10.5"/></svg>',
  size: '<svg class="qn-ico" viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="2"/><path d="M9.5 2.5v5.5H14"/></svg>',
  pin: '<svg class="qn-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 2.5h5l-.8 3.6 2 2.1v1.3H8.6V14L8 14.5 7.4 14V9.5H4.3V8.2l2-2.1-.8-3.6z"/></svg>',
};

const SIZE_PRESETS = [
  { id: 'sticky', label: '便签', w: 260, h: 240 },
  { id: 'pocket', label: '口袋', w: 300, h: 340 },
  { id: 'note', label: '随笔', w: 380, h: 480 },
  { id: 'long', label: '长文', w: 480, h: 600 },
];

function openQuickSizePopover(anchorEl, { w, h, onChange }) {
  document.querySelectorAll('.qn-doc-pop, .qn-size-pop').forEach((n) => n.remove());
  let curW = Math.round(w / 10) * 10;
  let curH = Math.round(h / 10) * 10;
  curW = Math.max(240, Math.min(640, curW));
  curH = Math.max(200, Math.min(760, curH));

  const pop = document.createElement('div');
  pop.className = 'ne-pop qn-size-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', '设置默认窗口尺寸');
  const r = anchorEl.getBoundingClientRect();
  pop.style.left = `${Math.max(8, Math.min(window.innerWidth - 252, r.right - 244))}px`;
  pop.style.top = `${Math.min(window.innerHeight - 210, r.bottom + 6)}px`;
  pop.innerHTML = `
    <div class="qn-sz-head">
      <span>默认尺寸</span>
      <span class="qn-sz-val" id="qnSzVal">${curW} × ${curH}</span>
    </div>
    <div class="qn-sz-presets">
      ${SIZE_PRESETS.map((p) => `<button type="button" class="qn-sz-pill${p.w === curW && p.h === curH ? ' on' : ''}" data-preset="${p.id}" data-w="${p.w}" data-h="${p.h}">${p.label}</button>`).join('')}
    </div>
    <label class="qn-sz-row">
      <span>宽</span>
      <input type="range" id="qnSzW" min="240" max="640" step="10" value="${curW}">
      <span class="qn-sz-num" id="qnSzWNum">${curW}</span>
    </label>
    <label class="qn-sz-row">
      <span>高</span>
      <input type="range" id="qnSzH" min="200" max="760" step="10" value="${curH}">
      <span class="qn-sz-num" id="qnSzHNum">${curH}</span>
    </label>`;
  document.body.appendChild(pop);

  const syncUI = (nw, nh) => {
    curW = nw;
    curH = nh;
    pop.querySelector('#qnSzVal').textContent = `${nw} × ${nh}`;
    pop.querySelector('#qnSzW').value = String(nw);
    pop.querySelector('#qnSzH').value = String(nh);
    pop.querySelector('#qnSzWNum').textContent = String(nw);
    pop.querySelector('#qnSzHNum').textContent = String(nh);
    pop.querySelectorAll('[data-preset]').forEach((b) => {
      b.classList.toggle('on', Number(b.dataset.w) === nw && Number(b.dataset.h) === nh);
    });
    onChange(nw, nh);
  };

  pop.addEventListener('click', (ev) => {
    const pb = ev.target.closest('[data-preset]');
    if (!pb) return;
    syncUI(Number(pb.dataset.w), Number(pb.dataset.h));
  });
  pop.querySelector('#qnSzW')?.addEventListener('input', (ev) => {
    syncUI(Number(ev.target.value), curH);
  });
  pop.querySelector('#qnSzH')?.addEventListener('input', (ev) => {
    syncUI(curW, Number(ev.target.value));
  });

  const cleanup = () => {
    pop.remove();
    document.removeEventListener('pointerdown', onOut, true);
    document.removeEventListener('keydown', onKey, true);
  };
  const onOut = (ev) => {
    if (!pop.contains(ev.target) && !anchorEl.contains(ev.target)) cleanup();
  };
  const onKey = (ev) => { if (ev.key === 'Escape') cleanup(); };
  document.addEventListener('pointerdown', onOut, true);
  document.addEventListener('keydown', onKey, true);
}

function openQuickDocMenu(anchorEl, curDocId, items, onPick, escFn) {
  document.querySelectorAll('.qn-doc-pop, .qn-size-pop').forEach((n) => n.remove());
  const pop = document.createElement('div');
  pop.className = 'ne-pop qn-doc-pop';
  pop.setAttribute('role', 'listbox');
  const r = anchorEl.getBoundingClientRect();
  pop.style.left = `${Math.max(8, Math.min(window.innerWidth - 232, r.left))}px`;
  pop.style.top = `${Math.min(window.innerHeight - 240, r.bottom + 6)}px`;
  pop.innerHTML = items.map((d) => `
    <button type="button" class="ne-slash-item${d.id === curDocId ? ' on' : ''}" role="option" aria-selected="${d.id === curDocId}" data-pick-doc="${escFn(d.id)}">
      <span class="ne-slash-meta"><b>${escFn(d.title)}</b><small>${formatQuietTime(d.updatedAt)}</small></span>
    </button>`).join('');
  document.body.appendChild(pop);
  const cleanup = () => {
    pop.remove();
    document.removeEventListener('pointerdown', onOut, true);
    document.removeEventListener('keydown', onKey, true);
  };
  const onOut = (ev) => {
    if (!pop.contains(ev.target) && !anchorEl.contains(ev.target)) cleanup();
  };
  const onKey = (ev) => { if (ev.key === 'Escape') cleanup(); };
  document.addEventListener('pointerdown', onOut, true);
  document.addEventListener('keydown', onKey, true);
  pop.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-pick-doc]');
    if (!btn) return;
    const id = btn.dataset.pickDoc;
    cleanup();
    onPick(id);
  });
}

function formatQuietTime(ts) {
  const t = Number(ts);
  if (!Number.isFinite(t) || t <= 0) return '今天';
  const d = new Date(t);
  const now = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()) {
    return `${hh}:${mm}`;
  }
  return `${d.getMonth() + 1}月${d.getDate()}日 ${hh}:${mm}`;
}

export function createNotesController(host) {
  let activeId = host.ls.get('activeNote', null);
  let viewMode = 'editor'; // 'editor' | 'graph'
  let searchQuery = '';
  let tagFilter = '';
  let sidebarLimit = PAGE_BATCH;
  let blocksLimit = BLOCK_BATCH;
  const isCompactEnv = () => document.body.classList.contains('quicknote-app') || window.innerWidth <= 920;
  const isOverlayOutlineEnv = () => isCompactEnv() || window.innerWidth <= 1180;
  let showSide = host.ls.get('notesSide', true) !== false;
  let showOutline = host.ls.get('notesOutline', true) !== false;
  let compactSideOpen = false;
  let compactOutlineOpen = false;
  const effSide = () => !zenMode && (isCompactEnv() ? compactSideOpen : showSide);
  const effOutline = () => !zenMode && (isOverlayOutlineEnv() ? compactOutlineOpen : showOutline);
  let zenMode = host.ls.get('notesZen', false) === true;
  let wideDoc = host.ls.get('notesWide', false) === true;
  let fontSizeScale = host.ls.get('notesFont', 'md'); // 'sm' | 'md' | 'lg'
  const collapsed = new Set(host.ls.get('notesCollapsed', []));

  let cachedDocsRef = null;
  let graphDirty = true;
  let cachedGraph = null;
  let saveTimer = 0;
  function syncDrawerClasses(container) {
    if (!container) return;
    container.classList.toggle('is-compact', isCompactEnv());
    container.classList.toggle('is-narrow-outline', isOverlayOutlineEnv());
    container.classList.toggle('side-collapsed', !effSide());
    container.classList.toggle('outline-collapsed', !effOutline());
    container.classList.toggle('outline-drawer-open', !zenMode && isOverlayOutlineEnv() && compactOutlineOpen);
    container.querySelector('#neSideBtn')?.classList.toggle('on', effSide());
    container.querySelector('#neOutlineBtn')?.classList.toggle('on', effOutline());
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', () => {
      const container = document.getElementById('notesView');
      if (!container || container.hidden) return;
      syncDrawerClasses(container);
    });
  }

  // Global floating quick-note window state (v:3 compact default 296x320 + pinned)
  const rawBox = host.ls.get('floatNoteBox', null);
  const savedBox = rawBox?.v === 3 ? rawBox : null;
  const floatState = {
    open: false,
    minimized: false,
    pinned: host.ls.get('floatNotePinned', false) === true,
    docId: host.ls.get('floatNoteId', null),
    blocksLimit: BLOCK_BATCH,
    x: Number.isFinite(savedBox?.x) ? savedBox.x : null,
    y: Number.isFinite(savedBox?.y) ? savedBox.y : null,
    w: Number.isFinite(savedBox?.w) ? Math.max(240, savedBox.w) : 296,
    h: Number.isFinite(savedBox?.h) ? Math.max(200, savedBox.h) : 320,
  };
  let quickNotePinned = host.ls.get('quickNotePinned', false) === true;
  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', (e) => {
      if (document.body.classList.contains('quicknote-app') && quickNotePinned) {
        e.preventDefault();
        e.returnValue = '';
      }
    });
  }

  let slashState = null; // { editorEl, doc, blockIndex, menuEl, idx }
  let linkPopState = null; // { editorEl, doc, blockIndex, popEl, idx, q }

  const docs = () => host.getDocs();
  const findDoc = (id) => docs().find((d) => d.id === id) || null;
  const invalidateGraph = () => { graphDirty = true; };

  function getGraph() {
    const list = docs();
    if (graphDirty || cachedDocsRef !== list || !cachedGraph) {
      cachedDocsRef = list;
      cachedGraph = nc.buildKnowledgeGraph(list);
      graphDirty = false;
    }
    return cachedGraph;
  }

  function ensureActiveDoc() {
    const list = docs();
    if (!list.length) {
      activeId = null;
      return null;
    }
    if (activeId && findDoc(activeId)) return findDoc(activeId);
    const first = [...list].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.updatedAt || 0) - (a.updatedAt || 0))[0];
    activeId = first?.id || null;
    if (activeId) host.ls.set('activeNote', activeId);
    return first || null;
  }

  function ensureFloatDoc() {
    if (floatState.docId && findDoc(floatState.docId)) return findDoc(floatState.docId);
    const d = ensureActiveDoc();
    if (d) {
      floatState.docId = d.id;
      host.ls.set('floatNoteId', d.id);
    }
    return d;
  }

  function setSaveStatus(saving) {
    const el = document.getElementById('neSaveStatus');
    if (!el) return;
    if (document.body.classList.contains('quicknote-app')) {
      el.textContent = saving ? '保存中' : '已保存';
    } else {
      el.textContent = saving ? '保存中…' : '已保存 ✓';
    }
    el.classList.toggle('saving', !!saving);
  }

  const pendingDocs = new Map();
  async function flushPendingDocs({ structural = false } = {}) {
    clearTimeout(saveTimer);
    saveTimer = 0;
    if (!pendingDocs.size) return;
    const batch = [...pendingDocs.values()];
    pendingDocs.clear();
    let failed = false;
    for (const target of batch) {
      try {
        await host.saveDoc(target, { structural });
      } catch (err) {
        failed = true;
        console.warn('saveDoc failed', target?.id, err);
      }
    }
    setSaveStatus(false);
    if (failed) host.toast?.('笔记保存失败，请检查存储空间', { error: true });
  }

  async function persistDoc(doc, { immediate = false, structural = false } = {}) {
    if (!doc) return;
    doc.updatedAt = Date.now();
    invalidateGraph();
    if (immediate) {
      pendingDocs.set(doc.id, doc);
      await flushPendingDocs({ structural });
      return;
    }
    setSaveStatus(true);
    pendingDocs.set(doc.id, doc);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { flushPendingDocs({ structural: false }); }, 260);
  }

  async function createNewNote({ title = '无标题笔记', parentId = null, icon = '📝', openInFloat = false } = {}) {
    const doc = nc.createNoteDoc({
      id: host.uid(),
      title,
      parentId,
      icon,
      blocks: [nc.createBlock('p', '')],
    });
    await host.saveDoc(doc, { structural: true });
    invalidateGraph();
    if (openInFloat) {
      floatState.docId = doc.id;
      host.ls.set('floatNoteId', doc.id);
    } else {
      activeId = doc.id;
      blocksLimit = BLOCK_BATCH;
      viewMode = 'editor';
      host.ls.set('activeNote', activeId);
    }
    refreshMainIfOpen();
    if (floatState.open) renderFloat();
    return doc;
  }

  function refreshMainIfOpen() {
    const el = document.getElementById('notesView');
    if (el && !el.hidden) renderView(el);
  }

  function selectDoc(id, { focusBlockId = null } = {}) {
    if (!findDoc(id)) return;
    activeId = id;
    viewMode = 'editor';
    blocksLimit = BLOCK_BATCH;
    if (isCompactEnv()) { compactSideOpen = false; compactOutlineOpen = false; }
    host.ls.set('activeNote', id);
    refreshMainIfOpen();
    if (focusBlockId) {
      requestAnimationFrame(() => {
        const blk = document.querySelector(`#notesView .ne-block[data-bid="${CSS.escape(focusBlockId)}"]`);
        blk?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }
  }

  // ---------- Inline formatting helpers ----------
  function focusCeAt(ce, atEnd = true) {
    if (!ce) return;
    ce.focus({ preventScroll: true });
    const sel = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(ce);
    range.collapse(!atEnd);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function getActiveEditable() {
    const ae = document.activeElement;
    if (ae?.classList?.contains('ne-ce')) return ae;
    return null;
  }

  function applyInlineFormat(kind, editorEl) {
    let ce = getActiveEditable();
    if (!ce && editorEl) ce = editorEl.querySelector('.ne-ce');
    if (!ce) return;
    ce.focus({ preventScroll: true });
    const cmdMap = { bold: 'bold', italic: 'italic', underline: 'underline', strike: 'strikeThrough' };
    if (cmdMap[kind]) {
      document.execCommand(cmdMap[kind], false, null);
      ce.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    if (kind === 'code' || kind === 'mark') {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount) return;
      const range = sel.getRangeAt(0);
      if (!ce.contains(range.commonAncestorContainer)) return;
      const tag = kind === 'code' ? 'code' : 'mark';
      const parentEl = range.commonAncestorContainer.nodeType === 1
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement;
      const existing = parentEl?.closest?.(tag);
      if (existing && ce.contains(existing)) {
        const textNode = document.createTextNode(existing.textContent || '');
        existing.replaceWith(textNode);
      } else if (!range.collapsed) {
        const node = document.createElement(tag);
        try {
          range.surroundContents(node);
        } catch {
          node.textContent = range.toString();
          range.deleteContents();
          range.insertNode(node);
        }
        const nextR = document.createRange();
        nextR.selectNodeContents(node);
        sel.removeAllRanges();
        sel.addRange(nextR);
      } else {
        const node = document.createElement(tag);
        node.textContent = kind === 'code' ? 'code' : '重点';
        range.insertNode(node);
        const nextR = document.createRange();
        nextR.selectNodeContents(node);
        sel.removeAllRanges();
        sel.addRange(nextR);
      }
      ce.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  // ---------- Slash & WikiLink Popovers ----------
  let activePopTeardown = null;
  function closePopovers() {
    slashState?.menuEl?.remove();
    slashState = null;
    linkPopState?.popEl?.remove();
    linkPopState = null;
    if (activePopTeardown) {
      const fn = activePopTeardown;
      activePopTeardown = null;
      fn();
    }
  }

  function renderSlashItems(menuEl, filterText, selIdx) {
    const q = filterText.toLowerCase();
    const list = nc.BLOCK_TYPES.filter((b) =>
      !q || b.t.includes(q) || b.label.includes(q) || b.hint.toLowerCase().includes(q),
    );
    menuEl._filtered = list;
    if (!list.length) {
      menuEl.innerHTML = `<div class="ne-pop-empty">没有匹配的块类型</div>`;
      return;
    }
    menuEl.innerHTML = list.map((b, i) => `
      <button type="button" class="ne-slash-item${i === selIdx ? ' on' : ''}" data-bt="${b.t}">
        <span class="ne-slash-ico">${host.esc(b.icon)}</span>
        <span class="ne-slash-meta"><b>${host.esc(b.label)}</b><small>${host.esc(b.hint)}</small></span>
      </button>`).join('');
  }

  function openSlashMenu(ce, doc, blockIndex, onConvert) {
    closePopovers();
    const menuEl = document.createElement('div');
    menuEl.className = 'ne-pop ne-slash-menu';
    menuEl.setAttribute('role', 'listbox');
    const r = ce.getBoundingClientRect();
    menuEl.style.left = `${Math.max(8, Math.min(window.innerWidth - 250, r.left))}px`;
    const below = r.bottom + 6;
    menuEl.style.top = `${below + 280 > window.innerHeight ? Math.max(8, r.top - 280) : below}px`;
    document.body.appendChild(menuEl);
    slashState = { ce, doc, blockIndex, menuEl, idx: 0, onConvert };
    renderSlashItems(menuEl, '', 0);
    menuEl.addEventListener('pointerdown', (ev) => ev.preventDefault());
    menuEl.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-bt]');
      if (!btn) return;
      const bt = btn.dataset.bt;
      const cb = slashState?.onConvert;
      closePopovers();
      cb?.(bt);
    });
  }

  function renderLinkPopItems(popEl, q, selIdx) {
    const matches = nc.searchNotes(docs(), q, { limit: 12 });
    const exactExists = q && docs().some((d) => (d.title || '').trim().toLowerCase() === q.trim().toLowerCase());
    popEl._items = matches.map((d) => ({ kind: 'existing', title: d.title || '无标题笔记', icon: d.icon || '📝', id: d.id }));
    if (q.trim() && !exactExists) {
      popEl._items.push({ kind: 'new', title: q.trim(), icon: '+' });
    }
    if (!popEl._items.length) {
      popEl.innerHTML = `<div class="ne-pop-empty">输入笔记标题以创建或链接…</div>`;
      return;
    }
    popEl.innerHTML = popEl._items.map((it, i) => `
      <button type="button" class="ne-slash-item${i === selIdx ? ' on' : ''}" data-li="${i}">
        <span class="ne-slash-ico">${host.esc(it.icon)}</span>
        <span class="ne-slash-meta"><b>${it.kind === 'new' ? `创建「${host.esc(it.title)}」` : host.esc(it.title)}</b><small>${it.kind === 'new' ? '新建并双向关联' : '已有笔记'}</small></span>
      </button>`).join('');
  }

  function openLinkPop(ce, doc, blockIndex, q, onPick) {
    if (!linkPopState) {
      closePopovers();
      const popEl = document.createElement('div');
      popEl.className = 'ne-pop ne-link-pop';
      const r = ce.getBoundingClientRect();
      popEl.style.left = `${Math.max(8, Math.min(window.innerWidth - 260, r.left + 12))}px`;
      const below = r.bottom + 6;
      popEl.style.top = `${below + 240 > window.innerHeight ? Math.max(8, r.top - 240) : below}px`;
      document.body.appendChild(popEl);
      linkPopState = { ce, doc, blockIndex, popEl, idx: 0, q, onPick };
      popEl.addEventListener('pointerdown', (ev) => ev.preventDefault());
      popEl.addEventListener('click', async (ev) => {
        const btn = ev.target.closest('[data-li]');
        if (!btn) return;
        const it = popEl._items?.[Number(btn.dataset.li)];
        if (!it) return;
        const cb = linkPopState?.onPick;
        closePopovers();
        if (it.kind === 'new') await createNewNote({ title: it.title, openInFloat: false });
        cb?.(it.title);
      });
    }
    linkPopState.q = q;
    linkPopState.idx = 0;
    renderLinkPopItems(linkPopState.popEl, q, 0);
  }

  function insertWikiTrigger(editorEl) {
    let ce = getActiveEditable() || editorEl?.querySelector('.ne-ce');
    if (!ce) return;
    ce.focus({ preventScroll: true });
    document.execCommand('insertText', false, '[[');
    ce.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // ---------- Block DOM builder & Shared Block Editor Engine ----------
  function blockHTML(b, olNum, { minimal = false } = {}) {
    const def = nc.BLOCK_MAP.get(b.t) || nc.BLOCK_TYPES[0];
    if (b.t === 'divider') {
      return `<div class="ne-block ne-b-divider" data-bid="${host.esc(b.id)}">
        ${minimal ? '' : '<div class="ne-gutter"><button type="button" class="ne-gbtn" data-blk-add title="在下方插入块">+</button><button type="button" class="ne-gbtn" data-blk-menu title="块操作">⋮⋮</button></div>'}
        <hr class="ne-hr">
      </div>`;
    }
    let lead = '';
    if (b.t === 'todo') {
      lead = `<button type="button" class="ne-todo-chk${b.done ? ' done' : ''}" data-blk-todo aria-pressed="${!!b.done}" aria-label="${b.done ? '标记未完成' : '标记完成'}"><svg viewBox="0 0 16 16"><path d="M3.5 8.5 6.5 11.5 12.5 4.5"/></svg></button>`;
    } else if (b.t === 'ul') {
      lead = `<span class="ne-bullet" aria-hidden="true">•</span>`;
    } else if (b.t === 'ol') {
      lead = `<span class="ne-ol-num" aria-hidden="true">${olNum}.</span>`;
    } else if (b.t === 'callout') {
      lead = `<span class="ne-co-ico" aria-hidden="true">${host.esc(b.icon || '💡')}</span>`;
    }
    const content = b.text || '';
    const extraCls = b.t === 'todo' && b.done ? ' is-done' : '';
    const ph = minimal && b.t === 'p' ? '记点什么…' : def.ph;
    return `<div class="ne-block ne-b-${b.t}${extraCls}" data-bid="${host.esc(b.id)}">
      ${minimal ? '' : '<div class="ne-gutter"><button type="button" class="ne-gbtn" data-blk-add title="在下方插入块">+</button><button type="button" class="ne-gbtn" data-blk-menu title="块操作">⋮⋮</button></div>'}
      <div class="ne-b-inner">${lead}<div class="ne-ce" contenteditable="true" spellcheck="false" data-ph="${host.esc(ph)}">${nc.sanitizeInlineHtml(content)}</div></div>
    </div>`;
  }

  function renderBlocksContainer(blocksEl, doc, limit, onAfterMutation, opts = {}) {
    const minimal = opts.minimal ?? blocksEl._minimal ?? false;
    blocksEl._minimal = minimal;
    const blocks = doc.blocks || [];
    const cap = Math.min(blocks.length, limit);
    let olCounter = 1;
    let html = '';
    for (let i = 0; i < cap; i++) {
      const b = blocks[i];
      if (b.t !== 'ol') olCounter = 1;
      html += blockHTML(b, olCounter, { minimal });
      if (b.t === 'ol') olCounter++;
    }
    if (blocks.length > cap) {
      html += `<button type="button" class="ne-load-more-blocks" data-load-more-blocks>继续加载其余 ${blocks.length - cap} 个段落块…</button>`;
    }
    blocksEl.innerHTML = html;
    blocksEl._doc = doc;
    blocksEl._onMutate = onAfterMutation;
  }

  async function appendQuickTodo(blocksEl, doc, limit, onAfterMutation, onMeta) {
    let nb;
    if (doc.blocks.length === 1 && doc.blocks[0].t === 'p' && !(doc.blocks[0].text || '').trim()) {
      doc.blocks[0].t = 'todo';
      doc.blocks[0].done = false;
      nb = doc.blocks[0];
    } else {
      nb = nc.createBlock('todo', '');
      doc.blocks.push(nb);
    }
    renderBlocksContainer(blocksEl, doc, limit, onAfterMutation, { minimal: true });
    focusCeAt(blocksEl.querySelector(`.ne-block[data-bid="${CSS.escape(nb.id)}"] .ne-ce`), false);
    await persistDoc(doc, { immediate: true });
    onMeta?.(doc);
  }

  function bindBlocksInteractions(container, { getDoc, getLimit, setLimit, onDocChanged, isFloat = false }) {
    container.addEventListener('click', async (e) => {
      const doc = getDoc();
      if (!doc) return;
      if (e.target.closest('[data-load-more-blocks]')) {
        setLimit(getLimit() + BLOCK_BATCH);
        renderBlocksContainer(container, doc, getLimit(), onDocChanged);
        return;
      }
      const blkEl = e.target.closest('.ne-block[data-bid]');
      if (!blkEl) return;
      const idx = doc.blocks.findIndex((b) => b.id === blkEl.dataset.bid);
      if (idx < 0) return;

      if (e.target.closest('[data-blk-todo]')) {
        const blk = doc.blocks[idx];
        blk.done = !blk.done;
        blkEl.classList.toggle('is-done', blk.done);
        const btn = blkEl.querySelector('[data-blk-todo]');
        btn?.classList.toggle('done', blk.done);
        btn?.setAttribute('aria-pressed', String(blk.done));
        await persistDoc(doc, { immediate: true });
        onDocChanged(doc, { metaOnly: true });
        return;
      }
      if (e.target.closest('[data-blk-add]')) {
        const nb = nc.createBlock('p', '');
        doc.blocks.splice(idx + 1, 0, nb);
        renderBlocksContainer(container, doc, getLimit(), onDocChanged);
        focusCeAt(container.querySelector(`.ne-block[data-bid="${CSS.escape(nb.id)}"] .ne-ce`), false);
        await persistDoc(doc, { immediate: true });
        onDocChanged(doc, { metaOnly: true });
        return;
      }
      const menuBtn = e.target.closest('[data-blk-menu]');
      if (menuBtn) {
        e.stopPropagation();
        closePopovers();
        const pop = document.createElement('div');
        pop.className = 'ne-pop ne-blk-menu';
        const r = menuBtn.getBoundingClientRect();
        pop.style.left = `${Math.max(8, Math.min(window.innerWidth - 210, r.left))}px`;
        pop.style.top = `${Math.min(window.innerHeight - 280, r.bottom + 4)}px`;
        pop.innerHTML = `
          <div class="ne-pop-lbl">转换为</div>
          <div class="ne-turn-grid">${nc.BLOCK_TYPES.map((bt) => `<button type="button" class="ne-turn-btn${doc.blocks[idx].t === bt.t ? ' on' : ''}" data-turn="${bt.t}"><b>${host.esc(bt.icon)}</b><span>${host.esc(bt.label)}</span></button>`).join('')}</div>
          <hr class="ne-pop-hr">
          <button type="button" class="ne-slash-item" data-act="up">↑ 上移一块</button>
          <button type="button" class="ne-slash-item" data-act="down">↓ 下移一块</button>
          <button type="button" class="ne-slash-item" data-act="dup">⎘ 复制此块</button>
          <button type="button" class="ne-slash-item danger" data-act="del">🗑 删除此块</button>`;
        document.body.appendChild(pop);
        const onOut = (ev) => { if (!pop.contains(ev.target)) closePopovers(); };
        document.addEventListener('pointerdown', onOut, true);
        activePopTeardown = () => { pop.remove(); document.removeEventListener('pointerdown', onOut, true); };
        pop.addEventListener('click', async (ev) => {
          const turnBtn = ev.target.closest('[data-turn]');
          const actBtn = ev.target.closest('[data-act]');
          closePopovers();
          if (turnBtn) {
            const nextT = turnBtn.dataset.turn;
            const b = doc.blocks[idx];
            b.t = nextT;
            if (nextT === 'todo' && b.done == null) b.done = false;
            if (nextT === 'callout' && !b.icon) b.icon = '💡';
            if (nextT === 'divider') b.text = '';
          } else if (actBtn) {
            const act = actBtn.dataset.act;
            if (act === 'up' && idx > 0) {
              const [m] = doc.blocks.splice(idx, 1);
              doc.blocks.splice(idx - 1, 0, m);
            } else if (act === 'down' && idx < doc.blocks.length - 1) {
              const [m] = doc.blocks.splice(idx, 1);
              doc.blocks.splice(idx + 1, 0, m);
            } else if (act === 'dup') {
              const orig = doc.blocks[idx];
              doc.blocks.splice(idx + 1, 0, nc.createBlock(orig.t, orig.text, orig));
            } else if (act === 'del') {
              if (doc.blocks.length > 1) doc.blocks.splice(idx, 1);
              else doc.blocks[0] = nc.createBlock('p', '');
            }
          }
          renderBlocksContainer(container, doc, getLimit(), onDocChanged);
          await persistDoc(doc, { immediate: true });
          onDocChanged(doc, { metaOnly: true });
        });
      }
    });

    container.addEventListener('input', (e) => {
      const ce = e.target.closest('.ne-ce');
      if (!ce) return;
      const doc = getDoc();
      const blkEl = ce.closest('.ne-block[data-bid]');
      const idx = doc?.blocks.findIndex((b) => b.id === blkEl?.dataset.bid);
      if (idx == null || idx < 0) return;
      const blk = doc.blocks[idx];
      const plain = ce.innerText.replace(/\r?\n$/, '');

      // Markdown prefix shortcut detection (e.g. "# ", "- ", "[] ", "> ", "---")
      if (blk.t === 'p') {
        const sc = nc.detectMarkdownShortcut(plain);
        if (sc) {
          blk.t = sc.type;
          blk.text = sc.text;
          if (sc.type === 'todo') blk.done = Boolean(sc.done);
          if (sc.type === 'callout') blk.icon = '💡';
          closePopovers();
          renderBlocksContainer(container, doc, getLimit(), onDocChanged);
          const nextCe = container.querySelector(`.ne-block[data-bid="${CSS.escape(blk.id)}"] .ne-ce`);
          focusCeAt(nextCe, true);
          persistDoc(doc);
          onDocChanged(doc, { metaOnly: true });
          return;
        }
      }

      blk.text = nc.sanitizeInlineHtml(ce.innerHTML);

      // Slash command popup ("/" at start of text)
      if (plain.startsWith('/') && !plain.includes(' ') && plain.length <= 16) {
        const q = plain.slice(1);
        if (!slashState || slashState.ce !== ce) {
          openSlashMenu(ce, doc, idx, async (bt) => {
            blk.t = bt;
            blk.text = '';
            if (bt === 'todo') blk.done = false;
            if (bt === 'callout') blk.icon = '💡';
            renderBlocksContainer(container, doc, getLimit(), onDocChanged);
            if (bt !== 'divider') focusCeAt(container.querySelector(`.ne-block[data-bid="${CSS.escape(blk.id)}"] .ne-ce`), false);
            await persistDoc(doc, { immediate: true });
            onDocChanged(doc, { metaOnly: true });
          });
        }
        slashState.idx = 0;
        renderSlashItems(slashState.menuEl, q, 0);
      } else if (slashState?.ce === ce) {
        closePopovers();
      }

      // Wiki-link autocomplete ("[[query" before closing "]]")
      const openBracket = plain.lastIndexOf('[[');
      if (openBracket >= 0 && plain.indexOf(']]', openBracket) === -1) {
        const lq = plain.slice(openBracket + 2);
        openLinkPop(ce, doc, idx, lq, (pickedTitle) => {
          const curPlain = ce.innerText;
          const bPos = curPlain.lastIndexOf('[[');
          const nextPlain = bPos >= 0 ? `${curPlain.slice(0, bPos)}[[${pickedTitle}]]` : `${curPlain}[[${pickedTitle}]]`;
          ce.innerText = nextPlain;
          blk.text = nc.sanitizeInlineHtml(ce.innerHTML);
          focusCeAt(ce, true);
          persistDoc(doc);
          onDocChanged(doc, { metaOnly: true });
        });
      } else if (linkPopState?.ce === ce) {
        closePopovers();
      }

      persistDoc(doc);
      onDocChanged(doc, { metaOnly: true, activeTyping: isFloat ? 'float' : 'main' });
    });

    container.addEventListener('keydown', async (e) => {
      const ce = e.target.closest('.ne-ce');
      if (!ce) return;
      const doc = getDoc();
      const blkEl = ce.closest('.ne-block[data-bid]');
      const idx = doc?.blocks.findIndex((b) => b.id === blkEl?.dataset.bid);
      if (idx == null || idx < 0) return;
      const blk = doc.blocks[idx];

      // Handle open Slash Menu navigation
      if (slashState?.ce === ce) {
        const items = slashState.menuEl._filtered || [];
        if (e.key === 'ArrowDown' && items.length) {
          e.preventDefault();
          slashState.idx = (slashState.idx + 1) % items.length;
          slashState.menuEl.querySelectorAll('.ne-slash-item').forEach((n, i) => n.classList.toggle('on', i === slashState.idx));
          return;
        }
        if (e.key === 'ArrowUp' && items.length) {
          e.preventDefault();
          slashState.idx = (slashState.idx - 1 + items.length) % items.length;
          slashState.menuEl.querySelectorAll('.ne-slash-item').forEach((n, i) => n.classList.toggle('on', i === slashState.idx));
          return;
        }
        if (e.key === 'Enter' && items.length) {
          e.preventDefault();
          const chosen = items[slashState.idx] || items[0];
          const cb = slashState.onConvert;
          closePopovers();
          cb?.(chosen.t);
          return;
        }
        if (e.key === 'Escape') { e.preventDefault(); closePopovers(); return; }
      }

      // Handle open Wiki-Link Popover navigation
      if (linkPopState?.ce === ce) {
        const items = linkPopState.popEl._items || [];
        if (e.key === 'ArrowDown' && items.length) {
          e.preventDefault();
          linkPopState.idx = (linkPopState.idx + 1) % items.length;
          linkPopState.popEl.querySelectorAll('.ne-slash-item').forEach((n, i) => n.classList.toggle('on', i === linkPopState.idx));
          return;
        }
        if (e.key === 'ArrowUp' && items.length) {
          e.preventDefault();
          linkPopState.idx = (linkPopState.idx - 1 + items.length) % items.length;
          linkPopState.popEl.querySelectorAll('.ne-slash-item').forEach((n, i) => n.classList.toggle('on', i === linkPopState.idx));
          return;
        }
        if (e.key === 'Enter' && items.length) {
          e.preventDefault();
          const chosen = items[linkPopState.idx] || items[0];
          const cb = linkPopState.onPick;
          closePopovers();
          if (chosen.kind === 'new') await createNewNote({ title: chosen.title });
          cb?.(chosen.title);
          return;
        }
        if (e.key === 'Escape') { e.preventDefault(); closePopovers(); return; }
      }

      // Inline text formatting hotkeys
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === 'b') { e.preventDefault(); applyInlineFormat('bold'); return; }
        if (k === 'i') { e.preventDefault(); applyInlineFormat('italic'); return; }
        if (k === 'u') { e.preventDefault(); applyInlineFormat('underline'); return; }
        if (k === 'e') { e.preventDefault(); applyInlineFormat('code'); return; }
        if (e.shiftKey && k === 'h') { e.preventDefault(); applyInlineFormat('mark'); return; }
      }

      // Code block allows Shift+Enter OR Enter cleanly; normal blocks split/create next block on Enter
      if (e.key === 'Enter' && !e.shiftKey && blk.t !== 'code') {
        e.preventDefault();
        const plain = ce.innerText.trim();
        if ((blk.t === 'ul' || blk.t === 'ol' || blk.t === 'todo') && !plain) {
          blk.t = 'p';
          delete blk.done;
          renderBlocksContainer(container, doc, getLimit(), onDocChanged);
          focusCeAt(container.querySelector(`.ne-block[data-bid="${CSS.escape(blk.id)}"] .ne-ce`), false);
          await persistDoc(doc, { immediate: true });
          onDocChanged(doc, { metaOnly: true });
          return;
        }
        const nextType = (blk.t === 'ul' || blk.t === 'ol' || blk.t === 'todo') ? blk.t : 'p';
        const nb = nc.createBlock(nextType, '');
        doc.blocks.splice(idx + 1, 0, nb);
        if (idx + 1 >= getLimit()) setLimit(getLimit() + 20);
        renderBlocksContainer(container, doc, getLimit(), onDocChanged);
        focusCeAt(container.querySelector(`.ne-block[data-bid="${CSS.escape(nb.id)}"] .ne-ce`), false);
        await persistDoc(doc, { immediate: true });
        onDocChanged(doc, { metaOnly: true });
        return;
      }

      // Backspace on empty block converts formatting to paragraph or removes block
      if (e.key === 'Backspace') {
        const plain = ce.innerText.replace(/\n/g, '');
        if (!plain) {
          e.preventDefault();
          if (blk.t !== 'p') {
            blk.t = 'p';
            delete blk.done;
            renderBlocksContainer(container, doc, getLimit(), onDocChanged);
            focusCeAt(container.querySelector(`.ne-block[data-bid="${CSS.escape(blk.id)}"] .ne-ce`), false);
          } else if (doc.blocks.length > 1) {
            const prevId = doc.blocks[Math.max(0, idx - 1)].id;
            doc.blocks.splice(idx, 1);
            renderBlocksContainer(container, doc, getLimit(), onDocChanged);
            focusCeAt(container.querySelector(`.ne-block[data-bid="${CSS.escape(prevId)}"] .ne-ce`), true);
          }
          await persistDoc(doc, { immediate: true });
          onDocChanged(doc, { metaOnly: true });
          return;
        }
      }

      if (e.key === 'ArrowUp' && idx > 0) {
        const sel = window.getSelection();
        if (sel?.isCollapsed && sel.anchorOffset === 0) {
          e.preventDefault();
          focusCeAt(container.querySelector(`.ne-block[data-bid="${CSS.escape(doc.blocks[idx - 1].id)}"] .ne-ce`), true);
        }
      } else if (e.key === 'ArrowDown' && idx < doc.blocks.length - 1) {
        const sel = window.getSelection();
        const len = ce.innerText.length;
        if (sel?.isCollapsed && sel.anchorOffset >= len) {
          e.preventDefault();
          focusCeAt(container.querySelector(`.ne-block[data-bid="${CSS.escape(doc.blocks[idx + 1].id)}"] .ne-ce`), false);
        }
      }
    });
  }

  // ---------- Main Notes Workspace Rendering ----------
  function renderSidebarTree(rootEl) {
    const all = docs();
    let html = '';
    if (searchQuery || tagFilter) {
      const hits = nc.searchNotes(all, searchQuery, { tag: tagFilter, limit: sidebarLimit });
      if (!hits.length) {
        html = `<div class="notes-tree-empty">没有找到匹配的笔记</div>`;
      } else {
        html = hits.map((d) => treeRowHTML(d, 0, false)).join('');
        if (hits.length >= sidebarLimit && all.length > sidebarLimit) {
          html += `<button type="button" class="ne-load-more-blocks" data-more-docs>加载更多笔记…</button>`;
        }
      }
    } else {
      const tree = nc.buildDocTree(all);
      const flat = [];
      const walk = (nodes) => {
        for (const n of nodes) {
          flat.push(n);
          if (n.children.length && !collapsed.has(n.doc.id)) walk(n.children);
        }
      };
      walk(tree);
      const slice = flat.slice(0, sidebarLimit);
      html = slice.map((n) => treeRowHTML(n.doc, n.depth, n.children.length > 0)).join('');
      if (flat.length > slice.length) {
        html += `<button type="button" class="ne-load-more-blocks" data-more-docs>显示更多笔记（还有 ${flat.length - slice.length} 篇）</button>`;
      }
    }
    rootEl.innerHTML = html || `<div class="notes-tree-empty">点击上方「+ 新建」开始记录</div>`;
  }

  function treeRowHTML(d, depth, hasKids) {
    const isExp = !collapsed.has(d.id);
    const active = d.id === activeId;
    return `<div class="nt-row${active ? ' on' : ''}${d.pinned ? ' pinned' : ''}" data-nid="${host.esc(d.id)}" style="--d:${Math.min(depth, 5)}">
      ${hasKids ? `<button type="button" class="nt-tw" data-nt-toggle aria-label="展开或折叠">${isExp ? '▾' : '▸'}</button>` : '<i class="nt-sp"></i>'}
      <span class="nt-ico">${host.esc(d.icon || '📝')}</span>
      <span class="nt-title">${host.esc(d.title || '无标题笔记')}</span>
      <span class="nt-acts">
        <button type="button" class="nt-act" data-nt-child title="新建子页面">+</button>
        <button type="button" class="nt-act" data-nt-pin title="${d.pinned ? '取消置顶' : '置顶'}">${d.pinned ? '★' : '☆'}</button>
        <button type="button" class="nt-act danger" data-nt-del title="删除笔记">×</button>
      </span>
    </div>`;
  }

  function renderOutlineAndLinks(root, doc) {
    const graph = getGraph();
    const stats = nc.computeDocStats(doc);
    const bl = graph.backlinks.get(doc.id) || [];
    const ol = graph.outlinks.get(doc.id) || [];

    const outlineEl = root.querySelector('#notesOutline');
    if (outlineEl) {
      outlineEl.hidden = !effOutline();
      outlineEl.innerHTML = `
        <div class="no-sec">
          <div class="no-head-row">
            <h4>页面大纲</h4>
            ${isCompactEnv() ? `<button type="button" class="icon-btn no-close-btn" id="noCloseDrawerBtn" aria-label="收起大纲" title="收起大纲">×</button>` : ''}
          </div>
          ${stats.headings.length
            ? `<div class="no-toc">${stats.headings.map((h) => `<button type="button" class="no-h lvl-${h.level}" data-jump-blk="${host.esc(h.id)}">${host.esc(h.text)}</button>`).join('')}</div>`
            : `<p class="no-empty">输入 # 或 /h2 生成目录大纲</p>`}
        </div>
        <div class="no-sec">
          <h4>双向链接 · ${ol.length + bl.length}</h4>
          ${bl.length ? `<div class="no-sub">反向引用（被提及 ${bl.length} 次）</div>
            <div class="no-links">${bl.map((x) => `<button type="button" class="no-link-btn" data-jump-doc="${host.esc(x.id)}"><span>${host.esc(x.icon)}</span><b>${host.esc(x.title)}</b></button>`).join('')}</div>` : ''}
          ${ol.length ? `<div class="no-sub">页面提及（${ol.length}）</div>
            <div class="no-links">${ol.map((x) => `<button type="button" class="no-link-btn${x.exists ? '' : ' ghost'}" ${x.id ? `data-jump-doc="${host.esc(x.id)}"` : `data-create-doc="${host.esc(x.title)}"`}><span>${x.exists ? '🔗' : '+'}</span><b>${host.esc(x.title)}</b></button>`).join('')}</div>` : ''}
          ${!bl.length && !ol.length ? `<p class="no-empty">在正文输入 [[笔记标题]] 即可串联知识网络</p>` : ''}
        </div>
        <div class="no-sec">
          <h4>统计</h4>
          <div class="no-stats">${stats.words} 词 · ${stats.blocks} 块${stats.todosTotal ? ` · 待办 ${stats.todosDone}/${stats.todosTotal}` : ''}</div>
        </div>`;
    }

    const backlinksEl = root.querySelector('#notesBacklinks');
    if (backlinksEl) {
      backlinksEl.innerHTML = `
        <div class="neb-head"><span>反向链接 (${bl.length})</span><button type="button" class="neb-graph-btn" data-mode="graph">在知识网络中查看 →</button></div>
        ${bl.length
          ? `<div class="neb-list">${bl.map((x) => `<button type="button" class="neb-card" data-jump-doc="${host.esc(x.id)}"><div class="neb-t">${host.esc(x.icon)} ${host.esc(x.title)}</div>${x.snippet ? `<div class="neb-s">${host.esc(x.snippet)}</div>` : ''}</button>`).join('')}</div>`
          : `<div class="neb-empty">暂无其他笔记引用此页面。试试在其他笔记输入 [[${host.esc(doc.title)}]] 来建立连接。</div>`}`;
    }

    const metaEl = root.querySelector('#neMetaLine');
    if (metaEl) {
      metaEl.textContent = `${stats.words} 词 · ${stats.blocks} 个内容块${stats.todosTotal ? ` · 待办 ${stats.todosDone}/${stats.todosTotal}` : ''}`;
    }
  }

  // ---------- Knowledge Graph Canvas Renderer ----------
  function mountGraphCanvas(wrapEl) {
    const graph = getGraph();
    const stats = graph.stats;
    wrapEl.innerHTML = `
      <div class="ng-bar">
        <div class="ng-title"><b>知识网络图谱</b><span>${stats.nodeCount} 篇笔记 · ${stats.edgeCount} 条双向链接 · ${stats.tagCount} 个标签</span></div>
        <div class="ng-ctrls">
          <input type="search" class="ng-search" id="ngSearch" placeholder="高亮筛选节点…">
          <button type="button" class="btn" id="ngResetBtn">居中重置</button>
          <button type="button" class="btn primary-soft" data-mode="editor">返回笔记</button>
        </div>
      </div>
      <div class="ng-stage" id="ngStage">
        <canvas id="notesGraphCanvas"></canvas>
        <div class="ng-inspector" id="ngInspector" hidden></div>
      </div>`;

    const canvas = wrapEl.querySelector('#notesGraphCanvas');
    const stage = wrapEl.querySelector('#ngStage');
    const insp = wrapEl.querySelector('#ngInspector');
    const ngSearch = wrapEl.querySelector('#ngSearch');
    const ctx = canvas.getContext('2d');

    const width = Math.max(600, stage.clientWidth || 900);
    const height = Math.max(420, stage.clientHeight || 560);
    const coords = nc.computeGraphLayout(graph, width, height);
    const adj = new Map();
    for (const nd of graph.nodes) adj.set(nd.id, new Set());
    for (const e of graph.edges) {
      adj.get(e.from)?.add(e.to);
      adj.get(e.to)?.add(e.from);
    }

    let cam = { x: 0, y: 0, z: 1 };
    let hovered = null;
    let selected = activeId && coords.has(activeId) ? activeId : null;
    let hlQuery = '';
    let dragPan = null;
    let raf = 0;

    function screenToWorld(sx, sy) {
      return { x: (sx - cam.x) / cam.z, y: (sy - cam.y) / cam.z };
    }

    function draw() {
      raf = 0;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cw = Math.max(300, stage.clientWidth);
      const ch = Math.max(300, stage.clientHeight);
      if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);

      const cs = getComputedStyle(document.documentElement);
      const cAccent = cs.getPropertyValue('--accent').trim() || '#5b7cfa';
      const cText = cs.getPropertyValue('--text').trim() || '#1f2023';
      const cMuted = cs.getPropertyValue('--text-3').trim() || '#8b8d94';
      const cEdge = cs.getPropertyValue('--border').trim() || 'rgba(130,130,145,.25)';

      ctx.save();
      ctx.translate(cam.x, cam.y);
      ctx.scale(cam.z, cam.z);

      const focusId = hovered || selected;
      const focusNeighbors = focusId ? adj.get(focusId) : null;

      // Edges
      for (const e of graph.edges) {
        const p1 = coords.get(e.from), p2 = coords.get(e.to);
        if (!p1 || !p2) continue;
        const hit = focusId && (e.from === focusId || e.to === focusId);
        ctx.strokeStyle = hit ? cAccent : cEdge;
        ctx.lineWidth = hit ? 1.8 / cam.z : 1 / cam.z;
        ctx.globalAlpha = focusId ? (hit ? 0.95 : 0.16) : (graph.edges.length > 1500 ? 0.28 : 0.6);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }

      // Nodes
      const showAllLabels = graph.nodes.length <= 80 || cam.z >= 1.25;
      for (const nd of graph.nodes) {
        const p = coords.get(nd.id);
        if (!p) continue;
        const r = Math.min(14, 4.5 + Math.sqrt(nd.degree) * 2.2);
        const matchQ = hlQuery && nd.title.toLowerCase().includes(hlQuery);
        const isFocus = nd.id === focusId;
        const isNeighbor = focusNeighbors?.has(nd.id);
        const dimmed = (focusId && !isFocus && !isNeighbor) || (hlQuery && !matchQ);

        ctx.globalAlpha = dimmed ? 0.22 : 1;
        ctx.fillStyle = isFocus || matchQ ? cAccent : isNeighbor ? cAccent : (nd.degree > 0 ? cText : cMuted);
        ctx.beginPath();
        ctx.arc(p.x, p.y, isFocus ? r * 1.28 : r, 0, Math.PI * 2);
        ctx.fill();

        if (isFocus || isNeighbor || matchQ || showAllLabels || nd.degree >= 4) {
          ctx.font = `${isFocus ? 600 : 500} ${Math.max(10, Math.min(13, 11.5 / Math.sqrt(cam.z)))}px system-ui, sans-serif`;
          ctx.fillStyle = isFocus ? cAccent : cText;
          ctx.textBaseline = 'middle';
          ctx.fillText(nd.title.slice(0, 22), p.x + r + 5 / cam.z, p.y);
        }
      }
      ctx.restore();
    }

    const scheduleDraw = () => { if (!raf) raf = requestAnimationFrame(draw); };
    draw();

    function showInspector(id) {
      const nd = graph.nodes.find((x) => x.id === id);
      if (!nd) { insp.hidden = true; return; }
      insp.hidden = false;
      const shownTags = nd.tags.slice(0, 6);
      const extraTags = nd.tags.length - shownTags.length;
      insp.innerHTML = `<div class="ng-insp-h"><span>${host.esc(nd.icon)}</span><b>${host.esc(nd.title)}</b></div>
        <div class="ng-insp-m">关联度：${nd.degree} 条链接${shownTags.length ? ` · #${shownTags.map(host.esc).join(' #')}${extraTags > 0 ? ` +${extraTags}` : ''}` : ''}</div>
        <button type="button" class="btn primary ng-insp-open" data-open-id="${host.esc(nd.id)}">打开这篇笔记</button>`;
    }
    if (selected) showInspector(selected);

    canvas.addEventListener('pointerdown', (e) => {
      const rect = canvas.getBoundingClientRect();
      const w = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
      let hit = null, bestD2 = (16 / cam.z) ** 2;
      for (const nd of graph.nodes) {
        const p = coords.get(nd.id);
        if (!p) continue;
        const d2 = (p.x - w.x) ** 2 + (p.y - w.y) ** 2;
        if (d2 < bestD2) { bestD2 = d2; hit = nd.id; }
      }
      dragPan = { pid: e.pointerId, sx: e.clientX, sy: e.clientY, cx: cam.x, cy: cam.y, moved: false, hit };
      try { canvas.setPointerCapture(e.pointerId); } catch {}
    });
    let hoverRaf = 0;
    let lastHoverEvt = null;
    canvas.addEventListener('pointermove', (e) => {
      if (dragPan && e.pointerId === dragPan.pid) {
        const dx = e.clientX - dragPan.sx, dy = e.clientY - dragPan.sy;
        if (Math.hypot(dx, dy) > 4) {
          dragPan.moved = true;
          cam.x = dragPan.cx + dx;
          cam.y = dragPan.cy + dy;
          scheduleDraw();
        }
        return;
      }
      lastHoverEvt = e;
      if (hoverRaf) return;
      hoverRaf = requestAnimationFrame(() => {
        hoverRaf = 0;
        const ev = lastHoverEvt;
        if (!ev) return;
        const rect = canvas.getBoundingClientRect();
        const w = screenToWorld(ev.clientX - rect.left, ev.clientY - rect.top);
      let hit = null, bestD2 = (16 / cam.z) ** 2;
      for (const nd of graph.nodes) {
        const p = coords.get(nd.id);
        if (!p) continue;
        const d2 = (p.x - w.x) ** 2 + (p.y - w.y) ** 2;
        if (d2 < bestD2) { bestD2 = d2; hit = nd.id; }
      }
      if (hit !== hovered) { hovered = hit; canvas.style.cursor = hit ? 'pointer' : 'grab'; scheduleDraw(); }
      });
    });
    canvas.addEventListener('pointerup', (e) => {
      if (!dragPan || e.pointerId !== dragPan.pid) return;
      const d = dragPan; dragPan = null;
      if (!d.moved) {
        selected = d.hit;
        showInspector(selected);
        scheduleDraw();
      }
    });
    canvas.addEventListener('dblclick', () => {
      if (selected) selectDoc(selected);
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left, py = e.clientY - rect.top;
      const k = Math.exp(-e.deltaY * 0.0015);
      const nz = Math.max(0.18, Math.min(4, cam.z * k));
      cam.x = px - ((px - cam.x) / cam.z) * nz;
      cam.y = py - ((py - cam.y) / cam.z) * nz;
      cam.z = nz;
      scheduleDraw();
    }, { passive: false });

    ngSearch?.addEventListener('input', (e) => { hlQuery = e.target.value.trim().toLowerCase(); scheduleDraw(); });
    wrapEl.querySelector('#ngResetBtn')?.addEventListener('click', () => { cam = { x: 0, y: 0, z: 1 }; scheduleDraw(); });
    insp?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-open-id]');
      if (btn) selectDoc(btn.dataset.openId);
    });
    wrapEl.querySelector('[data-mode="editor"]')?.addEventListener('click', () => { viewMode = 'editor'; refreshMainIfOpen(); });
  }

  // ---------- Main Workspace Event & DOM Wiring ----------
  function renderView(container) {
    if (!container) return;
    const doc = ensureActiveDoc();
    const graph = getGraph();
    const allTags = [...graph.tagMap.keys()].sort((a, b) => a.localeCompare(b, 'zh-CN')).slice(0, 30);

    container.classList.toggle('zen-mode', zenMode);
    syncDrawerClasses(container);
    container.dataset.font = fontSizeScale;
    container.innerHTML = `
      <aside class="notes-side" aria-label="笔记目录">
        <div class="ns-top">
          <div class="ns-head">
            <h2>笔记</h2>
            <div class="ns-head-btns">
              <button type="button" class="btn" id="nsGraphToggle" title="切换知识网络图谱">${viewMode === 'graph' ? '返回文档' : '知识网络'}</button>
              <button type="button" class="btn primary" id="nsNewBtn">+ 新建</button>
              ${isCompactEnv() ? `<button type="button" class="icon-btn" id="nsCloseDrawerBtn" title="收起目录">×</button>` : ''}
            </div>
          </div>
          <div class="ns-search-row">
            <input type="search" id="nsSearch" value="${host.esc(searchQuery)}" placeholder="搜索笔记标题、标签或正文…">
          </div>
          ${allTags.length ? `<div class="ns-tags"><button type="button" class="ns-tag${!tagFilter ? ' on' : ''}" data-tag="">全部</button>${allTags.map((t) => `<button type="button" class="ns-tag${tagFilter === t ? ' on' : ''}" data-tag="${host.esc(t)}">#${host.esc(t)}</button>`).join('')}</div>` : ''}
        </div>
        <div class="ns-tree" id="nsTree"></div>
      </aside>
      <div class="notes-main" id="notesMain"></div>
      ${viewMode === 'editor' && doc ? `<aside class="notes-outline" id="notesOutline" aria-label="大纲与双向链接"></aside>` : ''}`;

    renderSidebarTree(container.querySelector('#nsTree'));

    const mainEl = container.querySelector('#notesMain');
    if (viewMode === 'graph') {
      mountGraphCanvas(mainEl);
    } else if (!doc) {
      mainEl.innerHTML = `<div class="notes-empty"><span>📝</span><b>还没有笔记</b><p>参考 Notion 组织结构化文档、待办清单与双向知识网络</p><button type="button" class="btn primary" id="neEmptyCreate">+ 创建第一篇笔记</button></div>`;
      mainEl.querySelector('#neEmptyCreate')?.addEventListener('click', () => createNewNote({ title: '我的第一篇笔记' }));
    } else {
      const parentChain = [];
      let cur = doc.parentId ? findDoc(doc.parentId) : null;
      let guard = 0;
      while (cur && guard++ < 6) {
        parentChain.unshift(cur);
        cur = cur.parentId ? findDoc(cur.parentId) : null;
      }
      const recentSwitch = [...docs()].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 60);
      const isQuickApp = document.body.classList.contains('quicknote-app');
      if (isQuickApp) document.body.classList.toggle('qn-pinned', quickNotePinned);
      const quickMetaText = (d) => {
        const st = nc.computeDocStats(d);
        return `${formatQuietTime(d.updatedAt)} · ${st.words} 词${st.todosTotal ? ` · 待办 ${st.todosDone}/${st.todosTotal}` : ''}`;
      };

      mainEl.innerHTML = isQuickApp ? `
        <header class="ne-topbar qn-topbar">
          <div class="ne-top-left qn-top-left">
            <button type="button" class="icon-btn qn-ibtn${effSide() ? ' on' : ''}" id="neSideBtn" title="目录" aria-label="切换笔记目录">${QN_ICONS.sidebar}</button>
            <button type="button" class="qn-picker-btn" id="neQuickSwitch" aria-haspopup="listbox" aria-label="切换或选择笔记" title="切换已有笔记">
              <span class="qn-picker-lbl">${host.esc(doc.title)}</span>
              ${QN_ICONS.chevron}
            </button>
            <button type="button" class="icon-btn qn-ibtn" id="neQuickNewBtn" title="新建笔记" aria-label="新建笔记">${QN_ICONS.plus}</button>
          </div>
          <div class="ne-top-acts qn-top-acts">
            <span class="ne-save-status qn-save-pill" id="neSaveStatus" aria-live="polite">已保存</span>
            <button type="button" class="icon-btn qn-ibtn" id="neSizeBtn" title="调整默认窗口尺寸" aria-label="调整默认窗口尺寸">${QN_ICONS.size}</button>
            <button type="button" class="icon-btn qn-ibtn${quickNotePinned ? ' on' : ''}" id="nePinTopBtn" aria-pressed="${quickNotePinned}" title="${quickNotePinned ? '已固定（防止误关，点击取消）' : '固定当前窗口（防止误关）'}" aria-label="固定当前窗口">${QN_ICONS.pin}</button>
            <button type="button" class="icon-btn qn-ibtn" id="neExpandAppBtn" title="展开完整工作台" aria-label="展开完整工作台">${QN_ICONS.expand}</button>
          </div>
        </header>
        <div class="ne-scroll qn-scroll" id="neScroll">
          <article class="ne-doc qn-doc">
            <div class="ne-doc-head qn-doc-head">
              <input type="text" class="ne-title-input" id="neTitleInput" value="${host.esc(doc.title)}" placeholder="写个标题…">
            </div>
            <div class="qn-title-rule" aria-hidden="true"></div>
            <div class="ne-blocks qn-blocks" id="neBlocks"></div>
          </article>
        </div>
        <footer class="qn-mini-foot">
          <span class="qn-mini-meta" id="neMiniMeta">${quickMetaText(doc)}</span>
          <button type="button" class="qn-todo-btn" id="neQuickTodoBtn" title="添加一条待办">${QN_ICONS.todo}<span>待办</span></button>
        </footer>` : `
        <header class="ne-topbar">
          <div class="ne-top-left">
            <button type="button" class="icon-btn${effSide() ? ' on' : ''}" id="neSideBtn" title="收起 / 展开左侧目录">◧</button>
            <select class="ne-quick-switch" id="neQuickSwitch" aria-label="切换或选择笔记" title="快速切换已有笔记">
              ${recentSwitch.map((d) => `<option value="${host.esc(d.id)}" ${d.id === doc.id ? 'selected' : ''}>${host.esc(d.icon || '📝')} ${host.esc(d.title)}</option>`).join('')}
            </select>
            <button type="button" class="icon-btn" id="neQuickNewBtn" title="新建笔记">+</button>
            <div class="ne-crumbs">
              <button type="button" class="ne-crumb" data-mode="graph" title="打开知识网络图谱">🕸️ 图谱 (${graph.stats.edgeCount})</button>
              ${parentChain.map((p) => `<span class="ne-sep">/</span><button type="button" class="ne-crumb" data-jump-doc="${host.esc(p.id)}">${host.esc(p.icon || '📝')} ${host.esc(p.title)}</button>`).join('')}
            </div>
          </div>
          <div class="ne-top-acts">
            <span class="ne-save-status" id="neSaveStatus">已保存 ✓</span>
            <button type="button" class="icon-btn" id="neFontBtn" title="切换阅读字号：小 / 舒适 / 大">A</button>
            <button type="button" class="icon-btn${wideDoc ? ' on' : ''}" id="neWidthBtn" title="切换页宽：标准阅读 / 宽屏视图">⇔</button>
            <button type="button" class="icon-btn${zenMode ? ' on' : ''}" id="neZenBtn" title="专注阅读模式：隐藏两侧栏">⛶</button>
            <button type="button" class="btn" id="neFloatOpenBtn" title="开关悬浮笔记窗口 (Alt+N)">悬浮窗</button>
            <button type="button" class="btn" id="neExportMdBtn" title="导出 Markdown">导出 MD</button>
            <button type="button" class="icon-btn${effOutline() ? ' on' : ''}" id="neOutlineBtn" title="收起 / 展开右侧大纲与反向链接">☰</button>
          </div>
        </header>
        <div class="ne-fmtbar" id="neFmtBar" role="toolbar" aria-label="笔记格式工具栏">
          <select class="ne-blk-sel" id="neBlkSelect" title="段落类型">${nc.BLOCK_TYPES.map((b) => `<option value="${b.t}">${host.esc(b.icon)} ${host.esc(b.label)}</option>`).join('')}</select>
          <span class="sep"></span>
          <button type="button" class="ne-fbtn" data-inf="bold" title="加粗 (Ctrl+B)"><b>B</b></button>
          <button type="button" class="ne-fbtn" data-inf="italic" title="斜体 (Ctrl+I)"><i>I</i></button>
          <button type="button" class="ne-fbtn" data-inf="underline" title="下划线 (Ctrl+U)"><u>U</u></button>
          <button type="button" class="ne-fbtn" data-inf="code" title="行内代码 (Ctrl+E)"><code>&lt;/&gt;</code></button>
          <button type="button" class="ne-fbtn" data-inf="mark" title="荧光高亮 (Ctrl+Shift+H)"><mark>H</mark></button>
          <span class="sep"></span>
          <button type="button" class="ne-fbtn wide" data-in-link title="插入双向链接 [[...]]">[[ 双链</button>
        </div>
        <div class="ne-scroll" id="neScroll">
          <article class="ne-doc${wideDoc ? ' wide' : ''}">
            <div class="ne-doc-head">
              <button type="button" class="ne-icon-pick" id="neIconPick" title="更换图标">${host.esc(doc.icon || '📝')}</button>
              <input type="text" class="ne-title-input" id="neTitleInput" value="${host.esc(doc.title)}" placeholder="无标题笔记">
            </div>
            <div class="ne-props">
              <div class="ne-tags-row" id="neTagsRow">
                ${(doc.tags || []).map((t) => `<span class="ne-tag-pill">#${host.esc(t)}<button type="button" data-rm-tag="${host.esc(t)}" aria-label="移除标签">×</button></span>`).join('')}
                <input type="text" class="ne-tag-add" id="neTagAdd" placeholder="+ 添加标签 (回车)">
              </div>
              <div class="ne-meta-line" id="neMetaLine"></div>
            </div>
            <div class="ne-blocks" id="neBlocks"></div>
            <section class="ne-backlinks" id="notesBacklinks"></section>
          </article>
        </div>`;

      const blocksEl = mainEl.querySelector('#neBlocks');
      const syncQuickMeta = (d) => {
        if (!isQuickApp) return;
        const m = mainEl.querySelector('#neMiniMeta');
        if (!m) return;
        m.textContent = quickMetaText(d);
      };
      const onMutate = (d, info = {}) => {
        if (isQuickApp) syncQuickMeta(d);
        else renderOutlineAndLinks(container, d);
        if (info.activeTyping !== 'float' && floatState.open && floatState.docId === d.id) {
          syncFloatHeaderAndMeta(d);
        }
      };
      renderBlocksContainer(blocksEl, doc, blocksLimit, onMutate, { minimal: isQuickApp });
      mainEl.querySelector('#neQuickTodoBtn')?.addEventListener('click', () => {
        appendQuickTodo(blocksEl, doc, blocksLimit, onMutate, syncQuickMeta);
      });
      bindBlocksInteractions(blocksEl, {
        getDoc: () => findDoc(activeId),
        getLimit: () => blocksLimit,
        setLimit: (n) => { blocksLimit = n; },
        onDocChanged: onMutate,
      });
      renderOutlineAndLinks(container, doc);

      // Infinite scroll for 1,000+ block documents
      const scroller = mainEl.querySelector('#neScroll');
      scroller?.addEventListener('scroll', () => {
        if (doc.blocks.length > blocksLimit && scroller.scrollTop + scroller.clientHeight + 360 >= scroller.scrollHeight) {
          blocksLimit += BLOCK_BATCH;
          renderBlocksContainer(blocksEl, doc, blocksLimit, onMutate, { minimal: isQuickApp });
        }
      }, { passive: true });

      // Title editing
      const titleInput = mainEl.querySelector('#neTitleInput');
      titleInput?.addEventListener('input', () => {
        doc.title = titleInput.value.trim() || '无标题笔记';
        const rowTitle = container.querySelector(`.nt-row[data-nid="${CSS.escape(doc.id)}"] .nt-title`);
        if (rowTitle) rowTitle.textContent = doc.title;
        const crumbCur = container.querySelector('.ne-crumb.cur');
        if (crumbCur) crumbCur.textContent = `${doc.icon || '📝'} ${doc.title}`;
        const quickLbl = mainEl.querySelector('#neQuickSwitch .qn-picker-lbl');
        if (quickLbl) quickLbl.textContent = doc.title;
        persistDoc(doc);
      });

      // Icon cycling / picker
      mainEl.querySelector('#neIconPick')?.addEventListener('click', (e) => {
        closePopovers();
        const pop = document.createElement('div');
        pop.className = 'ne-pop ne-icon-pop';
        const r = e.currentTarget.getBoundingClientRect();
        pop.style.left = `${r.left}px`;
        pop.style.top = `${r.bottom + 6}px`;
        pop.innerHTML = nc.NOTE_ICONS.map((ic) => `<button type="button" class="ne-ip-btn" data-ic="${ic}">${ic}</button>`).join('');
        document.body.appendChild(pop);
        const onOut = (ev) => { if (!pop.contains(ev.target)) closePopovers(); };
        document.addEventListener('pointerdown', onOut, true);
        activePopTeardown = () => { pop.remove(); document.removeEventListener('pointerdown', onOut, true); };
        pop.addEventListener('click', async (ev) => {
          const btn = ev.target.closest('[data-ic]');
          if (!btn) return;
          doc.icon = btn.dataset.ic;
          closePopovers();
          await persistDoc(doc, { immediate: true });
          refreshMainIfOpen();
          if (floatState.open && floatState.docId === doc.id) renderFloat();
        });
      });

      // Tags add / remove
      mainEl.querySelector('#neTagAdd')?.addEventListener('keydown', async (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const val = e.currentTarget.value.replace(/^#+/, '').trim();
        if (!val) return;
        doc.tags ||= [];
        if (!doc.tags.includes(val)) doc.tags.push(val);
        await persistDoc(doc, { immediate: true });
        refreshMainIfOpen();
      });
      mainEl.querySelector('#neTagsRow')?.addEventListener('click', async (e) => {
        const rm = e.target.closest('[data-rm-tag]');
        if (!rm) return;
        doc.tags = (doc.tags || []).filter((t) => t !== rm.dataset.rmTag);
        await persistDoc(doc, { immediate: true });
        refreshMainIfOpen();
      });

      // Format toolbar (mousedown prevents stealing focus from active block)
      const fmtBar = mainEl.querySelector('#neFmtBar');
      fmtBar?.addEventListener('pointerdown', (e) => {
        if (e.target.closest('button')) e.preventDefault();
      });
      fmtBar?.addEventListener('click', (e) => {
        const fb = e.target.closest('[data-inf]');
        if (fb) { applyInlineFormat(fb.dataset.inf, blocksEl); return; }
        if (e.target.closest('[data-in-link]')) insertWikiTrigger(blocksEl);
      });
      mainEl.querySelector('#neBlkSelect')?.addEventListener('change', async (e) => {
        const ce = getActiveEditable() || blocksEl.querySelector('.ne-ce');
        const bid = ce?.closest('.ne-block[data-bid]')?.dataset.bid;
        const blk = doc.blocks.find((b) => b.id === bid) || doc.blocks[0];
        if (!blk) return;
        blk.t = e.target.value;
        if (blk.t === 'todo' && blk.done == null) blk.done = false;
        if (blk.t === 'callout' && !blk.icon) blk.icon = '💡';
        if (blk.t === 'divider') blk.text = '';
        renderBlocksContainer(blocksEl, doc, blocksLimit, onMutate);
        focusCeAt(blocksEl.querySelector(`.ne-block[data-bid="${CSS.escape(blk.id)}"] .ne-ce`), true);
        await persistDoc(doc, { immediate: true });
        onMutate(doc, { metaOnly: true });
      });

      mainEl.querySelector('#neSideBtn')?.addEventListener('click', () => {
        if (zenMode) { zenMode = false; host.ls.set('notesZen', false); container.classList.remove('zen-mode'); mainEl.querySelector('#neZenBtn')?.classList.remove('on'); }
        if (isCompactEnv()) {
          compactSideOpen = !compactSideOpen;
          if (compactSideOpen) compactOutlineOpen = false;
        } else {
          showSide = !showSide;
          host.ls.set('notesSide', showSide);
        }
        syncDrawerClasses(container);
      });
      container.querySelector('#nsCloseDrawerBtn')?.addEventListener('click', () => {
        compactSideOpen = false;
        syncDrawerClasses(container);
      });
      mainEl.addEventListener('pointerdown', (e) => {
        if ((!isCompactEnv() && !isOverlayOutlineEnv()) || (!compactSideOpen && !compactOutlineOpen)) return;
        if (e.target.closest('#neSideBtn, #neOutlineBtn')) return;
        if (isCompactEnv()) compactSideOpen = false;
        if (isOverlayOutlineEnv()) compactOutlineOpen = false;
        syncDrawerClasses(container);
      });
      const quickSwitchEl = mainEl.querySelector('#neQuickSwitch');
      if (isQuickApp) {
        quickSwitchEl?.addEventListener('click', (e) => {
          e.stopPropagation();
          openQuickDocMenu(quickSwitchEl, doc.id, recentSwitch, (id) => selectDoc(id), host.esc);
        });
        mainEl.querySelector('#neSizeBtn')?.addEventListener('click', (e) => {
          e.stopPropagation();
          const saved = host.ls.get('quickNoteWinSize', null);
          const curW = Number.isFinite(saved?.w) ? saved.w : (window.outerWidth > 180 ? window.outerWidth : 320);
          const curH = Number.isFinite(saved?.h) ? saved.h : (window.outerHeight > 180 ? window.outerHeight : 400);
          openQuickSizePopover(e.currentTarget, {
            w: curW,
            h: curH,
            onChange: (nw, nh) => {
              host.ls.set('quickNoteWinSize', { w: nw, h: nh });
              try { window.resizeTo(nw, nh); } catch {}
            },
          });
        });
        mainEl.querySelector('#nePinTopBtn')?.addEventListener('click', (e) => {
          quickNotePinned = !quickNotePinned;
          host.ls.set('quickNotePinned', quickNotePinned);
          const btn = e.currentTarget;
          btn.classList.toggle('on', quickNotePinned);
          btn.setAttribute('aria-pressed', String(quickNotePinned));
          btn.title = quickNotePinned ? '已固定（防止误关，点击取消）' : '固定当前窗口（防止误关）';
          document.body.classList.toggle('qn-pinned', quickNotePinned);
          host.toast(quickNotePinned ? '已固定当前窗口（防止误关）' : '已取消固定');
        });
      } else {
        quickSwitchEl?.addEventListener('change', (e) => {
          if (e.target.value) selectDoc(e.target.value);
        });
      }
      mainEl.querySelector('#neQuickNewBtn')?.addEventListener('click', () => createNewNote({ title: '快速笔记', icon: '⚡' }));
      mainEl.querySelector('#neFloatOpenBtn')?.addEventListener('click', () => openFloat(doc.id));
      mainEl.querySelector('#neExportMdBtn')?.addEventListener('click', async () => {
        const md = nc.docToMarkdown(doc);
        try {
          await navigator.clipboard.writeText(md);
          host.toast('已复制当前笔记的 Markdown 内容');
        } catch {
          host.toast('导出 Markdown 失败', { error: true });
        }
      });
      mainEl.querySelector('#neOutlineBtn')?.addEventListener('click', () => {
        if (zenMode) { zenMode = false; host.ls.set('notesZen', false); container.classList.remove('zen-mode'); mainEl.querySelector('#neZenBtn')?.classList.remove('on'); }
        if (isOverlayOutlineEnv()) {
          compactOutlineOpen = !compactOutlineOpen;
          if (compactOutlineOpen && isCompactEnv()) compactSideOpen = false;
        } else {
          showOutline = !showOutline;
          host.ls.set('notesOutline', showOutline);
        }
        renderOutlineAndLinks(container, doc);
        syncDrawerClasses(container);
      });
      mainEl.querySelector('#neZenBtn')?.addEventListener('click', () => {
        zenMode = !zenMode;
        host.ls.set('notesZen', zenMode);
        container.classList.toggle('zen-mode', zenMode);
        mainEl.querySelector('#neZenBtn')?.classList.toggle('on', zenMode);
      });
      mainEl.querySelector('#neWidthBtn')?.addEventListener('click', () => {
        wideDoc = !wideDoc;
        host.ls.set('notesWide', wideDoc);
        mainEl.querySelector('.ne-doc')?.classList.toggle('wide', wideDoc);
        mainEl.querySelector('#neWidthBtn')?.classList.toggle('on', wideDoc);
      });
      mainEl.querySelector('#neFontBtn')?.addEventListener('click', () => {
        const order = ['sm', 'md', 'lg'];
        const names = { sm: '紧凑字号', md: '舒适字号', lg: '大号阅读' };
        fontSizeScale = order[(order.indexOf(fontSizeScale) + 1) % order.length];
        host.ls.set('notesFont', fontSizeScale);
        container.dataset.font = fontSizeScale;
        host.toast(`已切换为「${names[fontSizeScale]}」`);
      });
      mainEl.querySelector('#neExpandAppBtn')?.addEventListener('click', () => {
        document.body.classList.remove('quicknote-app');
        refreshMainIfOpen();
      });
      blocksEl.addEventListener('focusin', (e) => {
        const bid = e.target.closest?.('.ne-block[data-bid]')?.dataset.bid;
        const b = doc.blocks.find((x) => x.id === bid);
        const sel = mainEl.querySelector('#neBlkSelect');
        if (b && sel) sel.value = b.t;
      });
    }

    // Sidebar + Outline + Backlinks delegation
    container.querySelector('#nsNewBtn')?.addEventListener('click', () => createNewNote());
    container.querySelector('#nsGraphToggle')?.addEventListener('click', () => {
      viewMode = viewMode === 'graph' ? 'editor' : 'graph';
      refreshMainIfOpen();
    });
    const nsSearch = container.querySelector('#nsSearch');
    nsSearch?.addEventListener('input', () => {
      searchQuery = nsSearch.value;
      sidebarLimit = PAGE_BATCH;
      renderSidebarTree(container.querySelector('#nsTree'));
    });
    container.querySelector('.ns-tags')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tag]');
      if (!btn) return;
      tagFilter = btn.dataset.tag;
      sidebarLimit = PAGE_BATCH;
      refreshMainIfOpen();
    });
    container.querySelector('#nsTree')?.addEventListener('click', async (e) => {
      if (e.target.closest('[data-more-docs]')) {
        sidebarLimit += 120;
        renderSidebarTree(container.querySelector('#nsTree'));
        return;
      }
      const row = e.target.closest('.nt-row[data-nid]');
      if (!row) return;
      const nid = row.dataset.nid;
      if (e.target.closest('[data-nt-toggle]')) {
        if (collapsed.has(nid)) collapsed.delete(nid);
        else collapsed.add(nid);
        host.ls.set('notesCollapsed', [...collapsed]);
        renderSidebarTree(container.querySelector('#nsTree'));
        return;
      }
      if (e.target.closest('[data-nt-child]')) {
        collapsed.delete(nid);
        await createNewNote({ parentId: nid, title: '子页面' });
        return;
      }
      if (e.target.closest('[data-nt-pin]')) {
        const target = findDoc(nid);
        if (target) {
          target.pinned = !target.pinned;
          await persistDoc(target, { immediate: true });
          refreshMainIfOpen();
        }
        return;
      }
      if (e.target.closest('[data-nt-del]')) {
        const target = findDoc(nid);
        if (!target) return;
        await host.deleteDoc(target.id);
        invalidateGraph();
        if (activeId === target.id) activeId = null;
        if (floatState.docId === target.id) floatState.docId = null;
        refreshMainIfOpen();
        if (floatState.open) renderFloat();
        host.toast(`已删除笔记「${target.title}」`);
        return;
      }
      selectDoc(nid);
    });

    container.addEventListener('click', async (e) => {
      if (e.target.closest('#noCloseDrawerBtn')) {
        compactOutlineOpen = false;
        container.classList.add('outline-collapsed');
        const ob = container.querySelector('#neOutlineBtn');
        if (ob) ob.classList.remove('on');
        const oe = container.querySelector('#notesOutline');
        if (oe) oe.hidden = true;
        return;
      }
      const jumpDoc = e.target.closest('[data-jump-doc]');
      if (jumpDoc) { selectDoc(jumpDoc.dataset.jumpDoc); return; }
      const createDoc = e.target.closest('[data-create-doc]');
      if (createDoc) { await createNewNote({ title: createDoc.dataset.createDoc }); return; }
      const jumpBlk = e.target.closest('[data-jump-blk]');
      if (jumpBlk) {
        const el = container.querySelector(`.ne-block[data-bid="${CSS.escape(jumpBlk.dataset.jumpBlk)}"]`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el?.classList.add('flash-hl');
        setTimeout(() => el?.classList.remove('flash-hl'), 900);
        return;
      }
      const modeBtn = e.target.closest('[data-mode]');
      if (modeBtn && !modeBtn.closest('.ng-bar')) {
        viewMode = modeBtn.dataset.mode;
        refreshMainIfOpen();
      }
    });
  }

  // ---------- Global Floating Quick-Note Window ----------
  function syncFloatHeaderAndMeta(doc) {
    const win = document.getElementById('floatNote');
    if (!win || !floatState.open || !doc) return;
    const stats = nc.computeDocStats(doc);
    const meta = win.querySelector('#fnMeta');
    if (meta) meta.textContent = `${formatQuietTime(doc.updatedAt)} · ${stats.words} 词${stats.todosTotal ? ` · 待办 ${stats.todosDone}/${stats.todosTotal}` : ''}`;
  }

  function clampFloatPos() {
    floatState.w = Math.max(240, Math.min(window.innerWidth - 24, floatState.w));
    floatState.h = Math.max(200, Math.min(window.innerHeight - 24, floatState.h));
    const maxX = Math.max(8, window.innerWidth - floatState.w - 12);
    const maxY = Math.max(8, window.innerHeight - floatState.h - 12);
    if (floatState.x == null || floatState.y == null) {
      floatState.x = Math.max(12, window.innerWidth - floatState.w - 28);
      floatState.y = Math.max(64, window.innerHeight - floatState.h - 28);
    } else {
      floatState.x = Math.max(8, Math.min(maxX, floatState.x));
      floatState.y = Math.max(8, Math.min(maxY, floatState.y));
    }
  }

  function renderFloat() {
    const win = document.getElementById('floatNote');
    if (!win) return;
    if (!win._resizeBound) {
      win._resizeBound = true;
      window.addEventListener('resize', () => {
        if (!floatState.open || floatState.minimized) return;
        clampFloatPos();
        win.style.left = `${floatState.x}px`;
        win.style.top = `${floatState.y}px`;
        win.style.width = `${floatState.w}px`;
        win.style.height = `${floatState.h}px`;
      });
    }
    const chip = document.getElementById('floatNoteChip');
    chip?.classList.toggle('on', floatState.open);
    chip?.setAttribute('aria-pressed', String(floatState.open));
    if (!floatState.open) {
      win.hidden = true;
      win.innerHTML = '';
      return;
    }

    let doc = ensureFloatDoc();
    if (!doc) {
      createNewNote({ title: '随手笔记', openInFloat: true });
      return;
    }

    win.hidden = false;
    win.classList.toggle('minimized', floatState.minimized);
    win.classList.toggle('is-pinned', floatState.pinned);
    clampFloatPos();

    if (floatState.minimized) {
      win.style.left = `${Math.max(12, window.innerWidth - 260)}px`;
      win.style.top = `${Math.max(12, window.innerHeight - 62)}px`;
      win.style.width = '';
      win.style.height = '';
      win.innerHTML = `
        <div class="fn-pill" id="fnRestore">
          <span>${host.esc(doc.icon || '📝')}</span>
          <b>${host.esc(doc.title)}</b>
          <span class="fn-pill-tag">${floatState.pinned ? '已固定' : '展开'}</span>
          <button type="button" class="fn-close-mini" id="fnClose" aria-label="关闭悬浮笔记">×</button>
        </div>`;
      win.querySelector('#fnRestore')?.addEventListener('click', (e) => {
        if (e.target.closest('#fnClose')) {
          if (floatState.pinned) {
            floatState.minimized = false;
            host.ls.set('floatNoteMin', false);
            renderFloat();
            host.toast('悬浮窗已固定，取消图钉后可关闭');
            return;
          }
          floatState.open = false;
          host.ls.set('floatNoteOpen', false);
          renderFloat();
          return;
        }
        floatState.minimized = false;
        host.ls.set('floatNoteMin', false);
        renderFloat();
      });
      return;
    }

    win.style.left = `${floatState.x}px`;
    win.style.top = `${floatState.y}px`;
    win.style.width = `${floatState.w}px`;
    win.style.height = `${floatState.h}px`;

    const all = [...docs()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 80);
    const stats = nc.computeDocStats(doc);

    win.innerHTML = `
      <div class="fn-head" id="fnDragBar">
        <span class="fn-grip" aria-hidden="true">${QN_ICONS.grip}</span>
        <button type="button" class="qn-picker-btn fn-picker-btn" id="fnDocSel" aria-haspopup="listbox" aria-label="切换笔记" title="切换已有笔记">
          <span class="qn-picker-lbl">${host.esc(doc.title)}</span>
          ${QN_ICONS.chevron}
        </button>
        <button type="button" class="fn-hbtn" id="fnSizeBtn" title="调整默认尺寸" aria-label="调整默认尺寸">${QN_ICONS.size}</button>
        <button type="button" class="fn-hbtn${floatState.pinned ? ' on' : ''}" id="fnPinBtn" aria-pressed="${floatState.pinned}" title="${floatState.pinned ? '已固定（点击取消固定）' : '固定悬浮窗（不消失）'}" aria-label="固定悬浮窗">${QN_ICONS.pin}</button>
        <button type="button" class="fn-hbtn" id="fnNewBtn" title="新建笔记" aria-label="新建笔记">${QN_ICONS.plus}</button>
        <button type="button" class="fn-hbtn" id="fnFullBtn" title="在完整笔记中打开" aria-label="在完整笔记中打开">${QN_ICONS.expand}</button>
        <button type="button" class="fn-hbtn" id="fnMinBtn" title="收起为浮标" aria-label="收起为浮标">${QN_ICONS.min}</button>
        <button type="button" class="fn-hbtn" id="fnCloseBtn" title="关闭悬浮笔记" aria-label="关闭悬浮笔记">${QN_ICONS.close}</button>
      </div>
      <div class="fn-body" id="fnBody">
        <input type="text" class="fn-title-inp" id="fnTitleInp" value="${host.esc(doc.title)}" placeholder="写个标题…">
        <div class="qn-title-rule" aria-hidden="true"></div>
        <div class="ne-blocks fn-blocks" id="fnBlocks"></div>
      </div>
      <div class="fn-foot">
        <span class="qn-mini-meta" id="fnMeta">${formatQuietTime(doc.updatedAt)} · ${stats.words} 词${stats.todosTotal ? ` · 待办 ${stats.todosDone}/${stats.todosTotal}` : ''}</span>
        <button type="button" class="qn-todo-btn" id="fnAddTodoBtn" title="添加一条待办">${QN_ICONS.todo}<span>待办</span></button>
        <div class="fn-resize" id="fnResize" aria-hidden="true">${QN_ICONS.resize}</div>
      </div>`;

    const fnBlocks = win.querySelector('#fnBlocks');
    const onFloatMutate = (d) => {
      syncFloatHeaderAndMeta(d);
      if (host.getActiveView() === 'notes' && activeId === d.id) refreshMainIfOpen();
    };
    renderBlocksContainer(fnBlocks, doc, floatState.blocksLimit, onFloatMutate, { minimal: true });
    bindBlocksInteractions(fnBlocks, {
      getDoc: () => findDoc(floatState.docId),
      getLimit: () => floatState.blocksLimit,
      setLimit: (n) => { floatState.blocksLimit = n; },
      onDocChanged: onFloatMutate,
      isFloat: true,
    });

    win.querySelector('#fnAddTodoBtn')?.addEventListener('click', () => {
      appendQuickTodo(fnBlocks, doc, floatState.blocksLimit, onFloatMutate, syncFloatHeaderAndMeta);
    });
    const fnSelBtn = win.querySelector('#fnDocSel');
    fnSelBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      openQuickDocMenu(fnSelBtn, doc.id, all, (id) => {
        floatState.docId = id;
        floatState.blocksLimit = BLOCK_BATCH;
        host.ls.set('floatNoteId', floatState.docId);
        renderFloat();
      }, host.esc);
    });
    win.querySelector('#fnSizeBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      openQuickSizePopover(e.currentTarget, {
        w: floatState.w,
        h: floatState.h,
        onChange: (nw, nh) => {
          floatState.w = nw;
          floatState.h = nh;
          clampFloatPos();
          win.style.left = `${floatState.x}px`;
          win.style.top = `${floatState.y}px`;
          win.style.width = `${floatState.w}px`;
          win.style.height = `${floatState.h}px`;
          host.ls.set('floatNoteBox', { v: 3, x: floatState.x, y: floatState.y, w: floatState.w, h: floatState.h });
        },
      });
    });
    win.querySelector('#fnPinBtn')?.addEventListener('click', (e) => {
      floatState.pinned = !floatState.pinned;
      host.ls.set('floatNotePinned', floatState.pinned);
      if (floatState.pinned) {
        floatState.open = true;
        host.ls.set('floatNoteOpen', true);
      }
      const btn = e.currentTarget;
      btn.classList.toggle('on', floatState.pinned);
      btn.setAttribute('aria-pressed', String(floatState.pinned));
      btn.title = floatState.pinned ? '已固定（点击取消固定）' : '固定悬浮窗（不消失）';
      win.classList.toggle('is-pinned', floatState.pinned);
      host.toast(floatState.pinned ? '已固定悬浮窗（刷新与切换不消失）' : '已取消固定');
    });
    win.querySelector('#fnNewBtn')?.addEventListener('click', () => createNewNote({ title: '随手笔记', openInFloat: true }));
    win.querySelector('#fnFullBtn')?.addEventListener('click', () => {
      activeId = doc.id;
      host.ls.set('activeNote', activeId);
      host.switchToNotes();
    });
    win.querySelector('#fnMinBtn')?.addEventListener('click', () => {
      floatState.minimized = true;
      host.ls.set('floatNoteMin', true);
      renderFloat();
    });
    win.querySelector('#fnCloseBtn')?.addEventListener('click', () => {
      if (floatState.pinned) {
        const pb = win.querySelector('#fnPinBtn');
        pb?.classList.remove('pulse-pin');
        requestAnimationFrame(() => pb?.classList.add('pulse-pin'));
        host.toast('悬浮窗已固定，取消图钉后可关闭');
        return;
      }
      floatState.open = false;
      host.ls.set('floatNoteOpen', false);
      renderFloat();
    });

    const fnTitle = win.querySelector('#fnTitleInp');
    fnTitle?.addEventListener('input', () => {
      doc.title = fnTitle.value.trim() || '无标题笔记';
      const lbl = win.querySelector('#fnDocSel .qn-picker-lbl');
      if (lbl) lbl.textContent = doc.title;
      persistDoc(doc);
    });

    // Drag to move window
    const dragBar = win.querySelector('#fnDragBar');
    dragBar?.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, select, option')) return;
      e.preventDefault();
      const sx = e.clientX, sy = e.clientY, ox = floatState.x, oy = floatState.y;
      const move = (ev) => {
        floatState.x = ox + (ev.clientX - sx);
        floatState.y = oy + (ev.clientY - sy);
        clampFloatPos();
        win.style.left = `${floatState.x}px`;
        win.style.top = `${floatState.y}px`;
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        host.ls.set('floatNoteBox', { v: 3, x: floatState.x, y: floatState.y, w: floatState.w, h: floatState.h });
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    });

    // Resize handle
    const resizer = win.querySelector('#fnResize');
    resizer?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const sx = e.clientX, sy = e.clientY, ow = floatState.w, oh = floatState.h;
      const move = (ev) => {
        floatState.w = Math.max(240, Math.min(window.innerWidth - 24, ow + (ev.clientX - sx)));
        floatState.h = Math.max(200, Math.min(window.innerHeight - 24, oh + (ev.clientY - sy)));
        win.style.width = `${floatState.w}px`;
        win.style.height = `${floatState.h}px`;
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        host.ls.set('floatNoteBox', { v: 3, x: floatState.x, y: floatState.y, w: floatState.w, h: floatState.h });
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    });
  }

  function openFloat(docId = null) {
    if (docId && findDoc(docId)) {
      floatState.docId = docId;
      host.ls.set('floatNoteId', docId);
    }
    floatState.open = true;
    floatState.minimized = false;
    host.ls.set('floatNoteOpen', true);
    host.ls.set('floatNoteMin', false);
    renderFloat();
  }

  function toggleFloat() {
    if (floatState.open && !floatState.minimized) {
      if (floatState.pinned) {
        const pb = document.querySelector('#fnPinBtn');
        pb?.classList.remove('pulse-pin');
        requestAnimationFrame(() => pb?.classList.add('pulse-pin'));
        host.toast('悬浮窗已固定，取消图钉后可关闭');
        return;
      }
      floatState.open = false;
      host.ls.set('floatNoteOpen', false);
      renderFloat();
    } else {
      openFloat();
    }
  }

  function restoreFloatIfOpen() {
    const pinned = host.ls.get('floatNotePinned', false) === true;
    floatState.pinned = pinned;
    if ((host.ls.get('floatNoteOpen', false) === true || pinned) && !document.body.classList.contains('quicknote-app')) {
      floatState.open = true;
      floatState.minimized = !pinned && host.ls.get('floatNoteMin', false) === true;
      renderFloat();
    }
  }

  async function createQuickNoteFromPayload(payload) {
    if (!payload) return null;
    if (payload.mode === 'new') {
      const doc = await createNewNote({ title: '快速笔记', icon: '⚡' });
      requestAnimationFrame(() => document.querySelector('#neTitleInput')?.focus());
      return { doc, appended: false };
    }
    const incomingBlocks = payload.body?.trim() ? nc.markdownToBlocks(payload.body) : [];
    if (payload.sourceUrl) {
      const label = payload.sourceTitle ? `来源：${payload.sourceTitle} (${payload.sourceUrl})` : `来源：${payload.sourceUrl}`;
      incomingBlocks.push(nc.createBlock('callout', label, { icon: '🔗' }));
    }
    if (!incomingBlocks.length) incomingBlocks.push(nc.createBlock('p', ''));

    // Append to existing note when user explicitly chose a target note
    const targetTitle = String(payload.appendTo || '').trim().toLowerCase();
    const existing = targetTitle ? docs().find((d) => (d.title || '').trim().toLowerCase() === targetTitle) : null;
    if (existing) {
      if (existing.blocks?.length && (existing.blocks.length > 1 || nc.htmlToPlainText(existing.blocks[0].text).trim())) {
        existing.blocks.push(nc.createBlock('divider', ''));
      }
      if (payload.title && payload.title !== existing.title) {
        existing.blocks.push(nc.createBlock('h3', payload.title));
      }
      existing.blocks.push(...incomingBlocks);
      if (payload.tags?.length) {
        existing.tags = [...new Set([...(existing.tags || []), ...payload.tags])];
      }
      await persistDoc(existing, { immediate: true, structural: true });
      activeId = existing.id;
      blocksLimit = Math.max(BLOCK_BATCH, existing.blocks.length);
      viewMode = 'editor';
      host.ls.set('activeNote', activeId);
      refreshMainIfOpen();
      if (floatState.open) renderFloat();
      return { doc: existing, appended: true };
    }

    const doc = nc.createNoteDoc({
      id: host.uid(),
      title: payload.title || payload.sourceTitle || '快捷摘录笔记',
      icon: payload.sourceUrl ? '🔗' : '⚡',
      tags: payload.tags || [],
      blocks: incomingBlocks,
    });
    await host.saveDoc(doc, { structural: true });
    invalidateGraph();
    activeId = doc.id;
    blocksLimit = BLOCK_BATCH;
    viewMode = 'editor';
    host.ls.set('activeNote', activeId);
    refreshMainIfOpen();
    if (floatState.open) renderFloat();
    return { doc, appended: false };
  }

  return {
    renderView,
    openFloat,
    toggleFloat,
    restoreFloatIfOpen,
    createNewNote,
    createQuickNoteFromPayload,
    invalidateGraph,
    isFloatOpen: () => floatState.open,
  };
}
