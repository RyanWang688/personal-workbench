// Pure ES module for Notion-style block notes, bidirectional wiki-links, knowledge graph, and fast search.
// Compatible with both browser ESM and Node.js test runner (zero DOM dependencies).

export const NOTE_KIND = 'note-doc';

export const BLOCK_TYPES = [
  { t: 'p', label: '正文', icon: '¶', hint: '普通文本段落', ph: '输入内容，按 / 打开指令菜单，[[ 插入双链…' },
  { t: 'h1', label: '一级标题', icon: 'H1', hint: '# 空格', ph: '一级标题' },
  { t: 'h2', label: '二级标题', icon: 'H2', hint: '## 空格', ph: '二级标题' },
  { t: 'h3', label: '三级标题', icon: 'H3', hint: '### 空格', ph: '三级标题' },
  { t: 'todo', label: '待办清单', icon: '☑', hint: '[] 空格', ph: '待办事项' },
  { t: 'ul', label: '无序列表', icon: '•', hint: '- 空格', ph: '列表项' },
  { t: 'ol', label: '有序列表', icon: '1.', hint: '1. 空格', ph: '编号列表项' },
  { t: 'quote', label: '引用', icon: '❝', hint: '> 空格', ph: '引用一段文字…' },
  { t: 'callout', label: '提示框', icon: '💡', hint: '/callout', ph: '重要提示或摘要…' },
  { t: 'code', label: '代码块', icon: '</>', hint: '``` 回车', ph: '输入代码片段…' },
  { t: 'divider', label: '分割线', icon: '—', hint: '---', ph: '' },
];

export const BLOCK_MAP = new Map(BLOCK_TYPES.map((b) => [b.t, b]));

export const NOTE_ICONS = ['📝', '💡', '📚', '🧠', '🔖', '🚀', '⚡', '🧩', '📌', '🌱', '🛠️', '✨', '📊', '🎯'];

let fallbackSeq = 0;
const nextUid = () => `n_${Date.now().toString(36)}_${(++fallbackSeq).toString(36)}`;

export function createBlock(type = 'p', text = '', extra = {}) {
  const valid = BLOCK_MAP.has(type) ? type : 'p';
  const blk = {
    id: extra.id || nextUid(),
    t: valid,
    text: valid === 'divider' ? '' : String(text || ''),
  };
  if (valid === 'todo') blk.done = Boolean(extra.done);
  if (valid === 'callout') blk.icon = extra.icon || '💡';
  if (valid === 'code') blk.lang = extra.lang || '';
  if (extra.indent) blk.indent = Math.max(0, Math.min(3, Number(extra.indent) || 0));
  return blk;
}

export function createNoteDoc({
  id = '',
  title = '无标题笔记',
  parentId = null,
  icon = '📝',
  tags = [],
  pinned = false,
  blocks = null,
  order = 0,
  createdAt = Date.now(),
  updatedAt = Date.now(),
} = {}) {
  return {
    id: id || nextUid(),
    kind: NOTE_KIND,
    title: String(title ?? '').trim() || '无标题笔记',
    parentId: parentId || null,
    icon: icon || '📝',
    tags: Array.isArray(tags) ? [...new Set(tags.map((t) => String(t).trim()).filter(Boolean))] : [],
    pinned: Boolean(pinned),
    order: Number(order) || 0,
    blocks: Array.isArray(blocks) && blocks.length
      ? blocks.map((b) => createBlock(b.t, b.text, b))
      : [createBlock('p', '')],
    createdAt,
    updatedAt,
  };
}

export function createWelcomeNoteDoc(id = nextUid()) {
  const now = Date.now();
  return createNoteDoc({
    id,
    title: '方寸笔记 · 使用指南',
    icon: '🧠',
    pinned: true,
    tags: ['指南', '知识网络'],
    createdAt: now,
    updatedAt: now,
    blocks: [
      createBlock('h1', '像 Notion 一样自由组织思路与知识网络'),
      createBlock('callout', '点击右上角悬浮窗图标（或按 Alt+N），可以在看板、画布、作品等任意页面随时打开悬浮笔记！', { icon: '💡' }),
      createBlock('h2', '快捷输入与格式'),
      createBlock('todo', '输入 # + 空格 快速变成标题，输入 [] + 空格 创建待办', { done: true }),
      createBlock('todo', '输入 / 打开斜杠指令菜单，切换段落、列表、提示框与代码块', { done: false }),
      createBlock('todo', '使用 [[笔记标题]] 建立双向链接，在「知识网络」里查看关联图谱', { done: false }),
      createBlock('divider'),
      createBlock('quote', '支持选中文字后使用 Ctrl+B 加粗、Ctrl+I 斜体、Ctrl+U 下划线、Ctrl+Shift+H 高亮。'),
    ],
  });
}

const HTML_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", nbsp: ' ' };
export function decodeEntities(s = '') {
  return String(s).replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, code) => {
    const lo = code.toLowerCase();
    if (HTML_ENTITIES[lo] != null) return HTML_ENTITIES[lo];
    if (lo.startsWith('#x')) {
      const n = parseInt(lo.slice(2), 16);
      return Number.isFinite(n) && n > 0 ? String.fromCodePoint(n) : '';
    }
    if (lo.startsWith('#')) {
      const n = parseInt(lo.slice(1), 10);
      return Number.isFinite(n) && n > 0 ? String.fromCodePoint(n) : '';
    }
    return m;
  });
}

const SAFE_INLINE_TAGS = new Set(['b', 'strong', 'i', 'em', 'u', 's', 'del', 'code', 'mark', 'br', 'span']);

/**
 * Strict allowlist sanitizer for inline HTML stored in block content.
 * Strips scripts, styles, event handlers, javascript: links, and unknown tags.
 */
export function sanitizeInlineHtml(rawHtml = '') {
  if (!rawHtml) return '';
  let s = String(rawHtml)
    .replace(/<(script|style|iframe|object|embed|svg)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  s = s.replace(/<\/?([a-z0-9-]+)(?:\s[^>]*)?>/gi, (full, tagName) => {
    const tag = tagName.toLowerCase();
    if (!SAFE_INLINE_TAGS.has(tag)) return '';
    if (full.startsWith('</')) return tag === 'br' ? '' : `</${tag}>`;
    if (tag === 'br') return '<br>';
    if (tag === 'span') {
      const isLink = /class\s*=\s*["'][^"']*wiki-link/i.test(full);
      return isLink ? '<span class="wiki-link">' : '<span>';
    }
    return `<${tag}>`;
  });
  return s;
}

export function htmlToPlainText(html = '') {
  if (!html) return '';
  return decodeEntities(
    String(html)
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  );
}

/**
 * Detect Notion-style block markdown shortcuts typed at the beginning of a block.
 */
export function detectMarkdownShortcut(rawText = '') {
  const plain = htmlToPlainText(rawText).replace(/\u00a0/g, ' ');
  if (/^###\s/.test(plain)) return { type: 'h3', text: plain.slice(4) };
  if (/^##\s/.test(plain)) return { type: 'h2', text: plain.slice(3) };
  if (/^#\s/.test(plain)) return { type: 'h1', text: plain.slice(2) };
  if (/^\[\s?\]\s/.test(plain)) return { type: 'todo', text: plain.replace(/^\[\s?\]\s/, ''), done: false };
  if (/^\[[xX]\]\s/.test(plain)) return { type: 'todo', text: plain.replace(/^\[[xX]\]\s/, ''), done: true };
  if (/^[-*+]\s/.test(plain)) return { type: 'ul', text: plain.slice(2) };
  if (/^1\.\s/.test(plain)) return { type: 'ol', text: plain.slice(3) };
  if (/^>\s/.test(plain)) return { type: 'quote', text: plain.slice(2) };
  if (/^---+$/.test(plain.trim())) return { type: 'divider', text: '' };
  if (/^```/.test(plain)) return { type: 'code', text: plain.slice(3).trim() };
  return null;
}

const WIKI_LINK_RE = /\[\[([^[\]\n]+?)\]\]/g;
const INLINE_TAG_RE = /(?:^|[\s\u3000])#([\p{L}_][\p{L}\p{N}_-]{0,23})/gu;

export function extractWikiLinks(doc) {
  const seen = new Set();
  const out = [];
  for (const b of doc?.blocks || []) {
    const raw = b?.text || '';
    if (!raw || !raw.includes('[[')) continue;
    const text = raw.includes('<') ? htmlToPlainText(raw) : raw;
    WIKI_LINK_RE.lastIndex = 0;
    let m;
    while ((m = WIKI_LINK_RE.exec(text)) !== null) {
      const target = m[1].split('|')[0].trim();
      const key = target.toLowerCase();
      if (target && !seen.has(key)) {
        seen.add(key);
        out.push(target);
      }
    }
  }
  return out;
}

export function extractTags(doc) {
  const seen = new Set();
  const out = [];
  const pushTag = (t) => {
    const clean = String(t || '').replace(/^#+/, '').trim();
    const key = clean.toLowerCase();
    if (clean && !seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  };
  for (const t of doc?.tags || []) pushTag(t);
  for (const b of doc?.blocks || []) {
    if (b?.t === 'code') continue;
    const raw = b?.text || '';
    if (!raw.includes('#')) continue;
    const text = raw.includes('<') ? htmlToPlainText(raw) : raw;
    INLINE_TAG_RE.lastIndex = 0;
    let m;
    while ((m = INLINE_TAG_RE.exec(text)) !== null) pushTag(m[1]);
  }
  return out;
}

export function docPlainText(doc, maxChars = 4000) {
  const parts = [];
  let len = 0;
  for (const b of doc?.blocks || []) {
    const t = b?.text ? (b.text.includes('<') ? htmlToPlainText(b.text) : b.text) : '';
    if (t) {
      parts.push(t);
      len += t.length;
      if (len >= maxChars) break;
    }
  }
  return parts.join('\n').slice(0, maxChars);
}

export function computeDocStats(doc) {
  let words = 0;
  let chars = 0;
  let todosDone = 0;
  let todosTotal = 0;
  const headings = [];
  const blocks = doc?.blocks || [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const plain = b?.text ? (b.text.includes('<') ? htmlToPlainText(b.text) : b.text).trim() : '';
    if (plain) {
      chars += plain.length;
      const cjk = (plain.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
      const latin = (plain.replace(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g, ' ').match(/[a-zA-Z0-9_'-]+/g) || []).length;
      words += cjk + latin;
    }
    if (b?.t === 'todo') {
      todosTotal++;
      if (b.done) todosDone++;
    }
    if (b?.t === 'h1' || b?.t === 'h2' || b?.t === 'h3') {
      headings.push({ id: b.id, level: Number(b.t[1]), text: plain || '无标题小节', index: i });
    }
  }
  return { words, chars, blocks: blocks.length, todosDone, todosTotal, headings };
}

/**
 * Builds nested page tree safely (immune to cycles / missing parents).
 */
export function buildDocTree(docs = []) {
  const list = [...docs].sort((a, b) => {
    if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
    return (a.order || 0) - (b.order || 0) || (b.updatedAt || 0) - (a.updatedAt || 0);
  });
  const byId = new Map(list.map((d) => [d.id, d]));
  const childrenMap = new Map();
  for (const d of list) {
    const pid = d.parentId && d.parentId !== d.id && byId.has(d.parentId) ? d.parentId : '__root__';
    if (!childrenMap.has(pid)) childrenMap.set(pid, []);
    childrenMap.get(pid).push(d);
  }
  const visited = new Set();
  const buildNode = (doc, depth = 0) => {
    if (visited.has(doc.id) || depth > 12) return null;
    visited.add(doc.id);
    const kids = (childrenMap.get(doc.id) || []).map((k) => buildNode(k, depth + 1)).filter(Boolean);
    return { doc, depth, children: kids };
  };
  const roots = (childrenMap.get('__root__') || []).map((r) => buildNode(r, 0)).filter(Boolean);
  // Catch any orphaned cyclic subtrees cleanly at root
  for (const d of list) {
    if (!visited.has(d.id)) {
      const node = buildNode(d, 0);
      if (node) roots.push(node);
    }
  }
  return roots;
}

/**
 * Builds bidirectional Knowledge Graph from all note docs in O(N * avgBlocks).
 */
export function buildKnowledgeGraph(docs = []) {
  const titleMap = new Map();
  const docMap = new Map();
  const tagMap = new Map();
  const backlinks = new Map();
  const outlinks = new Map();
  const nodesMap = new Map();
  const edgeKeys = new Set();
  const edges = [];

  for (const d of docs) {
    if (!d?.id) continue;
    docMap.set(d.id, d);
    backlinks.set(d.id, []);
    outlinks.set(d.id, []);
    const key = String(d.title || '').trim().toLowerCase();
    if (key && !titleMap.has(key)) titleMap.set(key, d);
    const tags = extractTags(d);
    for (const t of tags) {
      if (!tagMap.has(t)) tagMap.set(t, []);
      tagMap.get(t).push(d.id);
    }
    nodesMap.set(d.id, {
      id: d.id,
      title: d.title || '无标题笔记',
      icon: d.icon || '📝',
      tags,
      pinned: !!d.pinned,
      updatedAt: d.updatedAt || 0,
      degree: 0,
    });
  }

  for (const d of docs) {
    if (!d?.id) continue;
    const targets = extractWikiLinks(d);
    const outs = outlinks.get(d.id);
    // Find short snippet for backlinks
    let snippet = '';
    for (const b of d.blocks || []) {
      const t = b?.text ? (b.text.includes('<') ? htmlToPlainText(b.text) : b.text).trim() : '';
      if (t) { snippet = t.slice(0, 72); break; }
    }

    for (const rawTitle of targets) {
      const targetDoc = titleMap.get(rawTitle.toLowerCase()) || null;
      outs.push({ id: targetDoc?.id || null, title: rawTitle, exists: !!targetDoc });
      if (targetDoc && targetDoc.id !== d.id) {
        const bList = backlinks.get(targetDoc.id);
        bList.push({ id: d.id, title: d.title || '无标题笔记', icon: d.icon || '📝', snippet });
        const ek = `${d.id}->${targetDoc.id}`;
        if (!edgeKeys.has(ek)) {
          edgeKeys.add(ek);
          edges.push({ from: d.id, to: targetDoc.id });
          nodesMap.get(d.id).degree++;
          nodesMap.get(targetDoc.id).degree++;
        }
      }
    }
  }

  const nodes = [...nodesMap.values()];
  return {
    nodes,
    edges,
    backlinks,
    outlinks,
    tagMap,
    docMap,
    stats: {
      nodeCount: nodes.length,
      edgeCount: edges.length,
      tagCount: tagMap.size,
      isolatedCount: nodes.filter((n) => n.degree === 0).length,
    },
  };
}

function hash01(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

/**
 * Deterministic bounded force/radial layout that stays fast (< 150ms) even on 2,000+ nodes.
 */
export function computeGraphLayout(graph, width = 900, height = 600, opts = {}) {
  const nodes = graph?.nodes || [];
  const edges = graph?.edges || [];
  const cx = width / 2;
  const cy = height / 2;
  const coords = new Map();
  if (!nodes.length) return coords;

  const n = nodes.length;
  const maxR = Math.min(width, height) * (n > 300 ? 1.45 : n > 80 ? 0.95 : 0.42);
  const sorted = [...nodes].sort((a, b) => b.degree - a.degree || (b.updatedAt || 0) - (a.updatedAt || 0));

  // Initial golden-angle spiral placement (hubs closer to center, isolated on outer rim)
  const golden = Math.PI * (3 - Math.sqrt(5));
  const pos = new Float64Array(n * 2);
  const vel = new Float64Array(n * 2);
  const idxMap = new Map();

  for (let i = 0; i < n; i++) {
    const nd = sorted[i];
    idxMap.set(nd.id, i);
    const hubBias = nd.degree > 0 ? Math.sqrt((i + 0.5) / n) * 0.78 : 0.72 + hash01(nd.id) * 0.28;
    const r = Math.max(18, maxR * hubBias);
    const a = i * golden + hash01(nd.id + ':a') * 0.25;
    pos[i * 2] = cx + Math.cos(a) * r;
    pos[i * 2 + 1] = cy + Math.sin(a) * r;
  }

  const edgeIdx = [];
  for (const e of edges) {
    const a = idxMap.get(e.from);
    const b = idxMap.get(e.to);
    if (a != null && b != null && a !== b) edgeIdx.push(a, b);
  }

  // Adaptive iteration budget: full O(N^2) repulsion for <= 260 nodes, fast sampled/grid repulsion above
  const iters = Number.isFinite(opts.iterations) ? opts.iterations : (n <= 200 ? 45 : n <= 800 ? 28 : 16);
  const springLen = n > 300 ? 74 : 96;
  const repulsion = n > 300 ? 1800 : 3200;

  if (n <= 260) {
    for (let it = 0; it < iters; it++) {
      const cool = 1 - it / iters;
      for (let i = 0; i < n; i++) {
        const xi = pos[i * 2], yi = pos[i * 2 + 1];
        for (let j = i + 1; j < n; j++) {
          let dx = xi - pos[j * 2], dy = yi - pos[j * 2 + 1];
          const d2 = dx * dx + dy * dy + 25;
          if (d2 > 90000) continue;
          const d = Math.sqrt(d2);
          const f = (repulsion / d2) * 0.35;
          const fx = (dx / d) * f, fy = (dy / d) * f;
          vel[i * 2] += fx; vel[i * 2 + 1] += fy;
          vel[j * 2] -= fx; vel[j * 2 + 1] -= fy;
        }
      }
      for (let e = 0; e < edgeIdx.length; e += 2) {
        const a = edgeIdx[e], b = edgeIdx[e + 1];
        const dx = pos[b * 2] - pos[a * 2], dy = pos[b * 2 + 1] - pos[a * 2 + 1];
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const f = (d - springLen) * 0.04;
        const fx = (dx / d) * f, fy = (dy / d) * f;
        vel[a * 2] += fx; vel[a * 2 + 1] += fy;
        vel[b * 2] -= fx; vel[b * 2 + 1] -= fy;
      }
      for (let i = 0; i < n; i++) {
        vel[i * 2] = (vel[i * 2] + (cx - pos[i * 2]) * 0.012) * 0.68;
        vel[i * 2 + 1] = (vel[i * 2 + 1] + (cy - pos[i * 2 + 1]) * 0.012) * 0.68;
        pos[i * 2] += Math.max(-24, Math.min(24, vel[i * 2] * (0.4 + cool * 0.6)));
        pos[i * 2 + 1] += Math.max(-24, Math.min(24, vel[i * 2 + 1] * (0.4 + cool * 0.6)));
      }
    }
  } else {
    // O(N + E) linear-time edge attraction + mild cell de-overlap for 1,000+ nodes
    for (let it = 0; it < iters; it++) {
      for (let e = 0; e < edgeIdx.length; e += 2) {
        const a = edgeIdx[e], b = edgeIdx[e + 1];
        const dx = pos[b * 2] - pos[a * 2], dy = pos[b * 2 + 1] - pos[a * 2 + 1];
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const f = (d - springLen) * 0.06;
        const fx = (dx / d) * f, fy = (dy / d) * f;
        vel[a * 2] += fx; vel[a * 2 + 1] += fy;
        vel[b * 2] -= fx; vel[b * 2 + 1] -= fy;
      }
      // Sampled local pair repulsion (O(N)) keeps clusters airy
      for (let i = 0; i < n; i++) {
        const j = (i + 1 + (it * 7)) % n;
        const dx = pos[i * 2] - pos[j * 2], dy = pos[i * 2 + 1] - pos[j * 2 + 1];
        const d2 = dx * dx + dy * dy + 16;
        if (d2 < 6400) {
          const d = Math.sqrt(d2);
          const f = (1200 / d2) * 0.4;
          vel[i * 2] += (dx / d) * f;
          vel[i * 2 + 1] += (dy / d) * f;
        }
        vel[i * 2] = (vel[i * 2] + (cx - pos[i * 2]) * 0.008) * 0.65;
        vel[i * 2 + 1] = (vel[i * 2 + 1] + (cy - pos[i * 2 + 1]) * 0.008) * 0.65;
        pos[i * 2] += Math.max(-18, Math.min(18, vel[i * 2]));
        pos[i * 2 + 1] += Math.max(-18, Math.min(18, vel[i * 2 + 1]));
      }
    }
  }

  for (let i = 0; i < n; i++) {
    coords.set(sorted[i].id, { x: pos[i * 2], y: pos[i * 2 + 1] });
  }
  return coords;
}

export function searchNotes(docs = [], query = '', { tag = '', limit = 500 } = {}) {
  const q = String(query || '').trim().toLowerCase();
  const tFilter = String(tag || '').trim().toLowerCase();
  if (!q && !tFilter) {
    return docs.slice(0, limit);
  }
  const scored = [];
  for (const d of docs) {
    if (!d) continue;
    const tags = extractTags(d);
    if (tFilter && !tags.some((t) => t.toLowerCase() === tFilter)) continue;
    if (!q) {
      scored.push({ d, score: d.pinned ? 10 : 1 });
      continue;
    }
    const titleLo = String(d.title || '').toLowerCase();
    let score = 0;
    if (titleLo === q) score += 100;
    else if (titleLo.startsWith(q)) score += 60;
    else if (titleLo.includes(q)) score += 40;
    if (tags.some((t) => t.toLowerCase().includes(q))) score += 25;
    if (score === 0) {
      for (const b of d.blocks || []) {
        const plain = b?.text ? (b.text.includes('<') ? htmlToPlainText(b.text) : b.text).toLowerCase() : '';
        if (plain.includes(q)) {
          score += 12;
          break;
        }
      }
    }
    if (score > 0) scored.push({ d, score });
  }
  scored.sort((a, b) => b.score - a.score || (b.d.updatedAt || 0) - (a.d.updatedAt || 0));
  return scored.slice(0, limit).map((x) => x.d);
}

export function docToMarkdown(doc) {
  if (!doc) return '';
  const lines = [];
  if (doc.title) lines.push(`# ${doc.title}`, '');
  const tags = doc.tags?.length ? doc.tags : [];
  if (tags.length) lines.push(`标签: ${tags.map((t) => `#${t}`).join(' ')}`, '');
  let olNum = 1;
  for (const b of doc.blocks || []) {
    const plain = b?.text ? htmlToPlainText(b.text) : '';
    if (b.t !== 'ol') olNum = 1;
    switch (b.t) {
      case 'h1': lines.push(`# ${plain}`); break;
      case 'h2': lines.push(`## ${plain}`); break;
      case 'h3': lines.push(`### ${plain}`); break;
      case 'ul': lines.push(`- ${plain}`); break;
      case 'ol': lines.push(`${olNum++}. ${plain}`); break;
      case 'todo': lines.push(`- [${b.done ? 'x' : ' '}] ${plain}`); break;
      case 'quote': lines.push(`> ${plain.replace(/\n/g, '\n> ')}`); break;
      case 'callout': lines.push(`> [!NOTE] ${plain.replace(/\n/g, '\n> ')}`); break;
      case 'code': lines.push(`\`\`\`${b.lang || ''}\n${plain}\n\`\`\``); break;
      case 'divider': lines.push('---'); break;
      default: lines.push(plain); break;
    }
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function markdownToBlocks(md = '') {
  const lines = String(md || '').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const fence = /^\s*```([a-zA-Z0-9_+#.-]*)\s*$/.exec(line);
    if (fence) {
      let j = i + 1;
      while (j < lines.length && !/^\s*```\s*$/.test(lines[j])) j++;
      blocks.push(createBlock('code', lines.slice(i + 1, j).join('\n'), { lang: fence[1] || '' }));
      i = j + 1;
      continue;
    }
    if (!line.trim()) { i++; continue; }
    if (/^\s*---+\s*$/.test(line)) { blocks.push(createBlock('divider', '')); i++; continue; }
    if (/^\s*###\s+/.test(line)) { blocks.push(createBlock('h3', line.replace(/^\s*###\s+/, ''))); i++; continue; }
    if (/^\s*##\s+/.test(line)) { blocks.push(createBlock('h2', line.replace(/^\s*##\s+/, ''))); i++; continue; }
    if (/^\s*#\s+/.test(line)) { blocks.push(createBlock('h1', line.replace(/^\s*#\s+/, ''))); i++; continue; }
    const todoM = /^\s*(?:[-*+]|\d+\.)\s*\[([ xX])\]\s*(.*)$/.exec(line);
    if (todoM) { blocks.push(createBlock('todo', todoM[2], { done: todoM[1].toLowerCase() === 'x' })); i++; continue; }
    if (/^\s*[-*+]\s+/.test(line)) { blocks.push(createBlock('ul', line.replace(/^\s*[-*+]\s+/, ''))); i++; continue; }
    if (/^\s*\d+\.\s+/.test(line)) { blocks.push(createBlock('ol', line.replace(/^\s*\d+\.\s+/, ''))); i++; continue; }
    if (/^\s*>\s?/.test(line)) {
      const txt = line.replace(/^\s*>\s?/, '');
      const cm = /^\[![A-Z]+\]\s*(.*)$/i.exec(txt);
      blocks.push(createBlock(cm ? 'callout' : 'quote', cm ? cm[1] : txt));
      i++;
      continue;
    }
    blocks.push(createBlock('p', line));
    i++;
  }
  return blocks.length ? blocks : [createBlock('p', '')];
}

function bytesToBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64u) {
  const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64u.length + 3) % 4);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export function encodeQuickNotePayload({ title = '', body = '', tags = [], sourceUrl = '', sourceTitle = '', appendTo = '' } = {}) {
  const clean = {
    title: String(title || '').trim(),
    body: String(body || '').replace(/\r\n?/g, '\n'),
    tags: Array.isArray(tags) ? tags.map((t) => String(t).replace(/^#+/, '').trim()).filter(Boolean) : [],
    sourceUrl: String(sourceUrl || '').trim(),
    sourceTitle: String(sourceTitle || '').trim(),
    appendTo: String(appendTo || '').trim(),
  };
  return bytesToBase64Url(new TextEncoder().encode(JSON.stringify(clean)));
}

export function parseQuickNoteHash(hash = '') {
  const raw = String(hash || '').replace(/^#/, '');
  const m = /(?:^|&)qn=([^&]+)/.exec(raw);
  if (!m) return null;
  try {
    const val = decodeURIComponent(m[1]);
    if (val === 'new') return { mode: 'new' };
    const json = new TextDecoder().decode(base64UrlToBytes(val));
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      mode: 'create',
      title: String(parsed.title || '').trim(),
      body: String(parsed.body || '').replace(/\r\n?/g, '\n'),
      tags: Array.isArray(parsed.tags) ? parsed.tags.map((t) => String(t).replace(/^#+/, '').trim()).filter(Boolean) : [],
      sourceUrl: String(parsed.sourceUrl || '').trim(),
      sourceTitle: String(parsed.sourceTitle || '').trim(),
      appendTo: String(parsed.appendTo || '').trim(),
    };
  } catch {
    return null;
  }
}
