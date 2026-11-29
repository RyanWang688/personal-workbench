export const WIDGET_TYPES = new Set(['table', 'todo', 'code', 'callout', 'rich']);

export const isWidgetType = (t) => WIDGET_TYPES.has(t);

const HTML_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  middot: '·',
  mdash: '—',
  ndash: '–',
  hellip: '…',
};

export function decodeHtmlEntities(str = '') {
  return String(str).replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, code) => {
    const lo = code.toLowerCase();
    if (HTML_ENTITIES[lo] != null) return HTML_ENTITIES[lo];
    if (lo.startsWith('#x')) {
      const n = parseInt(lo.slice(2), 16);
      return Number.isFinite(n) && n > 0 ? String.fromCodePoint(n) : m;
    }
    if (lo.startsWith('#')) {
      const n = parseInt(lo.slice(1), 10);
      return Number.isFinite(n) && n > 0 ? String.fromCodePoint(n) : m;
    }
    return m;
  });
}

function escapeHtml(s = '') {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function stripTags(html = '', preserveNewlines = false) {
  let s = String(html)
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, preserveNewlines ? '\n' : ' ');
  if (preserveNewlines) {
    s = s.replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, '\n');
  }
  s = s.replace(/<[^>]+>/g, '');
  s = decodeHtmlEntities(s);
  return preserveNewlines
    ? s.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
    : s.replace(/\s+/g, ' ').trim();
}

function parsePipeCells(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === '|') {
      cur += '|';
      i++;
    } else if (s[i] === '|') {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += s[i];
    }
  }
  cells.push(cur.trim());
  return cells;
}

function isPipeSeparator(line, expectedCols = 0) {
  if (!line || !line.includes('|') && !/^\s*:?-{2,}:?\s*$/.test(line)) return null;
  const cells = parsePipeCells(line);
  if (expectedCols && cells.length !== expectedCols && Math.abs(cells.length - expectedCols) > 1) return null;
  if (!cells.length || !cells.every((c) => /^:?-{2,}:?$/.test(c))) return null;
  return cells.map((c) => {
    if (c.startsWith(':') && c.endsWith(':')) return 'center';
    if (c.endsWith(':')) return 'right';
    return 'left';
  });
}

function cleanTitleLine(line = '') {
  return line
    .trim()
    .replace(/^#{1,6}\s+/, '')
    .replace(/^\*{1,2}(.+?)\*{1,2}:?$/, '$1')
    .replace(/[:：]\s*$/, '')
    .trim();
}

const TODO_MD_RE = /^\s*(?:[-*+]|\d+\.)\s*\[([ xX✓✔])\]\s*(.+)$/;
const TODO_UNI_RE = /^\s*([☐☑✅✓✔⬜])\s+(.+)$/;

function matchTodoLine(line) {
  let m = TODO_MD_RE.exec(line);
  if (m) return { done: m[1].toLowerCase() === 'x' || m[1] === '✓' || m[1] === '✔', text: m[2].trim() };
  m = TODO_UNI_RE.exec(line);
  if (m) return { done: m[1] !== '☐' && m[1] !== '⬜', text: m[2].trim() };
  return null;
}

const CALLOUT_LABELS = {
  tip: '提示',
  note: '说明',
  warning: '注意',
  important: '重要',
  caution: '警告',
  quote: '引用',
};

function normalizeTableData(headers, rows, aligns = []) {
  const cols = Math.max(
    headers.length,
    ...rows.map((r) => r.length),
    1,
  );
  const padRow = (r) => Array.from({ length: cols }, (_, i) => String(r[i] ?? '').trim());
  return {
    headers: padRow(headers),
    rows: rows.map(padRow),
    aligns: Array.from({ length: cols }, (_, i) => aligns[i] || 'left'),
  };
}

function parseSingleHtmlTable(tableHtml) {
  const trMatches = [...tableHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];
  if (!trMatches.length) return null;
  const parsedRows = trMatches.map((m) => {
    const cells = [...m[1].matchAll(/<(th|td)\b([^>]*)>([\s\S]*?)<\/\1>/gi)].map((cm) => {
      const attrs = cm[2] || '';
      const alignM = /\balign\s*=\s*["']?(left|center|right)/i.exec(attrs)
        || /text-align\s*:\s*(left|center|right)/i.exec(attrs);
      return {
        isTh: cm[1].toLowerCase() === 'th',
        align: alignM ? alignM[1].toLowerCase() : 'left',
        text: stripTags(cm[3]),
      };
    });
    return cells;
  }).filter((r) => r.length > 0);
  if (!parsedRows.length) return null;
  const hasThead = /<thead\b/i.test(tableHtml) || parsedRows[0].every((c) => c.isTh);
  const headers = parsedRows[0].map((c) => c.text);
  const aligns = parsedRows[0].map((c) => c.align);
  const bodyRows = (hasThead || parsedRows.length > 1 ? parsedRows.slice(1) : []).map((r) => r.map((c) => c.text));
  return { type: 'table', data: normalizeTableData(headers, bodyRows, aligns) };
}

function parseCheckboxListHtml(listHtml, prevHeading = '') {
  const liMatches = [...listHtml.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)];
  const items = [];
  for (const m of liMatches) {
    const raw = m[1];
    const cb = /<input\b[^>]*type\s*=\s*["']?checkbox["']?[^>]*>/i.exec(raw);
    if (!cb) continue;
    const done = /\bchecked\b/i.test(cb[0]) || /aria-checked\s*=\s*["']?true/i.test(cb[0]);
    const text = stripTags(raw.replace(cb[0], ''));
    if (text) items.push({ text, done });
  }
  if (!items.length) return null;
  return { type: 'todo', data: { title: prevHeading, items } };
}

function parsePreCodeHtml(preHtml) {
  const codeM = /<code\b([^>]*)>([\s\S]*?)<\/code>/i.exec(preHtml);
  const attrs = codeM?.[1] || '';
  const langM = /\b(?:class|data-lang|data-language)\s*=\s*["'][^"']*\blanguage-([a-z0-9_+#.-]+)/i.exec(attrs)
    || /\blanguage-([a-z0-9_+#.-]+)/i.exec(preHtml);
  const rawCode = codeM ? codeM[2] : preHtml.replace(/^<pre\b[^>]*>|<\/pre>$/gi, '');
  const code = decodeHtmlEntities(rawCode.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).replace(/^\n+|\n+$/g, '');
  if (!code) return null;
  return { type: 'code', data: { lang: langM ? langM[1] : '', code } };
}

function extractLeadingTitleFromHtml(fragment) {
  const h = /<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>\s*$/i.exec(fragment.trim());
  if (h) return stripTags(h[1]);
  const p = /<p\b[^>]*>\s*(?:<(?:strong|b)>([\s\S]*?)<\/(?:strong|b)>)\s*:?\s*<\/p>\s*$/i.exec(fragment.trim());
  if (p) return cleanTitleLine(stripTags(p[1]));
  return '';
}

export function htmlToBlocks(html = '') {
  if (!html || typeof html !== 'string') return [];
  const cleaned = html
    .replace(/^[\s\S]*?<!--StartFragment-->/i, '')
    .replace(/<!--EndFragment-->[\s\S]*$/i, '')
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '')
    .trim();

  const tokenRe = /<table\b[\s\S]*?<\/table>|<pre\b[\s\S]*?<\/pre>|<blockquote\b[\s\S]*?<\/blockquote>|<(?:ul|ol)\b[\s\S]*?<\/\1>/gi;
  // Find balanced/non-nested top-level matches for tables, pres, blockquotes, and checkbox lists
  const specialRe = /<table\b[\s\S]*?<\/table>|<pre\b[\s\S]*?<\/pre>|<blockquote\b[\s\S]*?<\/blockquote>|<(ul|ol)\b(?:(?!<\1\b)[\s\S])*?<\/\1>/gi;
  const blocks = [];
  let lastIdx = 0;
  let m;
  while ((m = specialRe.exec(cleaned)) !== null) {
    const beforeHtml = cleaned.slice(lastIdx, m.index);
    const segment = m[0];
    let parsed = null;
    if (/^<table\b/i.test(segment)) {
      const beforeStripped = stripTags(beforeHtml, true);
      if (beforeStripped) blocks.push(...parseMarkdownBlocks(beforeStripped));
      parsed = parseSingleHtmlTable(segment);
    } else if (/^<pre\b/i.test(segment)) {
      const beforeStripped = stripTags(beforeHtml, true);
      if (beforeStripped) blocks.push(...parseMarkdownBlocks(beforeStripped));
      parsed = parsePreCodeHtml(segment);
    } else if (/^<blockquote\b/i.test(segment)) {
      const beforeStripped = stripTags(beforeHtml, true);
      if (beforeStripped) blocks.push(...parseMarkdownBlocks(beforeStripped));
      const inner = stripTags(segment.replace(/^<blockquote\b[^>]*>|<\/blockquote>$/gi, ''), true);
      if (inner) {
        const callout = parseCalloutText(inner);
        blocks.push(callout);
      }
      lastIdx = specialRe.lastIndex;
      continue;
    } else if (/checkbox/i.test(segment)) {
      const prevTitle = extractLeadingTitleFromHtml(beforeHtml);
      const beforeWithoutTitle = prevTitle
        ? beforeHtml.replace(/(?:<h[1-6]\b[^>]*>[\s\S]*?<\/h[1-6]>|<p\b[^>]*>\s*<(?:strong|b)>[\s\S]*?<\/(?:strong|b)>\s*:?\s*<\/p>)\s*$/i, '')
        : beforeHtml;
      const beforeStripped = stripTags(beforeWithoutTitle, true);
      if (beforeStripped) blocks.push(...parseMarkdownBlocks(beforeStripped));
      parsed = parseCheckboxListHtml(segment, prevTitle);
    }
    if (parsed) {
      blocks.push(parsed);
      lastIdx = specialRe.lastIndex;
    }
  }
  if (!blocks.length) return [];
  const tailText = stripTags(cleaned.slice(lastIdx), true);
  if (tailText) blocks.push(...parseMarkdownBlocks(tailText));
  return blocks;
}

function parseCalloutText(raw) {
  const lines = raw.split('\n');
  const first = lines[0]?.trim() || '';
  const tagM = /^\[!(TIP|NOTE|WARNING|IMPORTANT|CAUTION)\]\s*(.*)$/i.exec(first);
  if (tagM) {
    const kind = tagM[1].toLowerCase();
    const rest = [tagM[2], ...lines.slice(1)].filter((l, idx) => idx > 0 || l.trim()).join('\n').trim();
    return { type: 'callout', data: { kind, title: CALLOUT_LABELS[kind] || kind, text: rest } };
  }
  return { type: 'callout', data: { kind: 'quote', title: '引用', text: raw.trim() } };
}

function looksLikeStructuredMarkdown(text) {
  const lines = text.split('\n');
  let headings = 0;
  let bullets = 0;
  let bolds = 0;
  let codes = 0;
  for (const line of lines) {
    if (/^\s*#{1,4}\s+\S/.test(line)) headings++;
    if (/^\s*(?:[-*+]|\d+\.)\s+\S/.test(line)) bullets++;
    if (/\*\*[^*\n]+\*\*/.test(line)) bolds++;
    if (/`[^`\n]+`/.test(line)) codes++;
  }
  return headings >= 1 || bullets >= 2 || (bullets >= 1 && (bolds >= 1 || codes >= 1)) || bolds >= 2 || (codes >= 1 && lines.length >= 2);
}

function flushProseChunk(chunkLines, out) {
  const text = chunkLines.join('\n').replace(/^\n+|\n+$/g, '');
  if (!text.trim()) return;
  // Check for TSV table inside prose chunk (>= 2 rows, >= 2 consistent tab-separated columns)
  const lines = text.split('\n').filter((l) => l.trim().length > 0);
  if (lines.length >= 2 && lines.every((l) => l.includes('\t'))) {
    const splitRows = lines.map((l) => l.split('\t').map((c) => c.trim()));
    const colCount = splitRows[0].length;
    if (colCount >= 2 && splitRows.every((r) => r.length === colCount)) {
      out.push({
        type: 'table',
        data: normalizeTableData(splitRows[0], splitRows.slice(1)),
      });
      return;
    }
  }
  if (looksLikeStructuredMarkdown(text)) {
    out.push({ type: 'rich', text });
  } else {
    out.push({ type: 'text', text });
  }
}

export function parseMarkdownBlocks(rawText = '') {
  const norm = String(rawText).replace(/\r\n?/g, '\n');
  if (!norm.trim()) return [];
  const lines = norm.split('\n');
  const blocks = [];
  let prose = [];

  const flushProse = () => {
    if (prose.length) {
      flushProseChunk(prose, blocks);
      prose = [];
    }
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    // 1. Fenced code block ```lang ... ```
    const fenceM = /^\s*```([a-zA-Z0-9_+#.-]*)\s*$/.exec(line);
    if (fenceM) {
      let j = i + 1;
      while (j < lines.length && !/^\s*```\s*$/.test(lines[j])) j++;
      if (j < lines.length) {
        flushProse();
        blocks.push({
          type: 'code',
          data: { lang: fenceM[1] || '', code: lines.slice(i + 1, j).join('\n') },
        });
        i = j + 1;
        continue;
      }
    }

    // 2. Markdown pipe table (header row with |, separator row | --- |, plus 0+ body rows)
    if (i + 1 < lines.length && line.includes('|')) {
      const headers = parsePipeCells(line);
      const aligns = headers.length >= 1 ? isPipeSeparator(lines[i + 1], headers.length) : null;
      if (aligns && (headers.length >= 2 || line.trim().startsWith('|'))) {
        flushProse();
        const rows = [];
        let j = i + 2;
        while (j < lines.length && lines[j].trim() && lines[j].includes('|') && !isPipeSeparator(lines[j])) {
          rows.push(parsePipeCells(lines[j]));
          j++;
        }
        blocks.push({ type: 'table', data: normalizeTableData(headers, rows, aligns) });
        i = j;
        continue;
      }
    }

    // 3. Todo checklist block (- [ ] / * [x] / ☐ / ☑ / ✅)
    if (matchTodoLine(line)) {
      let title = '';
      // Pull immediately preceding single heading / bold title line into the todo card header
      while (prose.length && !prose[prose.length - 1].trim()) prose.pop();
      if (prose.length && (/^\s*#{1,6}\s+\S/.test(prose[prose.length - 1]) || /^\s*\*{1,2}[^*\n]+\*{1,2}:?\s*$/.test(prose[prose.length - 1]))) {
        title = cleanTitleLine(prose.pop());
      }
      flushProse();
      const items = [];
      let j = i;
      while (j < lines.length) {
        const tm = matchTodoLine(lines[j]);
        if (tm) {
          items.push(tm);
          j++;
        } else if (!lines[j].trim() && j + 1 < lines.length && matchTodoLine(lines[j + 1])) {
          j++;
        } else {
          break;
        }
      }
      blocks.push({ type: 'todo', data: { title, items } });
      i = j;
      continue;
    }

    // 4. Callout / Blockquote (> ...)
    if (/^\s*>\s?/.test(line)) {
      flushProse();
      const qLines = [];
      let j = i;
      while (j < lines.length && /^\s*>\s?/.test(lines[j])) {
        qLines.push(lines[j].replace(/^\s*>\s?/, ''));
        j++;
      }
      blocks.push(parseCalloutText(qLines.join('\n')));
      i = j;
      continue;
    }

    prose.push(line);
    i++;
  }

  flushProse();
  return blocks;
}

export function parseClipboard(plainText = '', htmlText = '') {
  const html = String(htmlText || '').trim();
  const plain = String(plainText || '').replace(/\r\n?/g, '\n');

  if (html && /<(?:table|pre|blockquote)\b|type\s*=\s*["']?checkbox/i.test(html)) {
    const fromHtml = htmlToBlocks(html);
    if (fromHtml.length) {
      // Avoid downgrading HTML rich fallback to plain text if plain actually has markdown syntax we already parsed via parseMarkdownBlocks
      return fromHtml;
    }
  }
  return parseMarkdownBlocks(plain);
}

export function tableToMarkdown(data) {
  if (!data?.headers?.length) return '';
  const escCell = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  const sep = (a) => (a === 'center' ? ':---:' : a === 'right' ? '---:' : '---');
  const hLine = `| ${data.headers.map(escCell).join(' | ')} |`;
  const sLine = `| ${data.headers.map((_, i) => sep(data.aligns?.[i])).join(' | ')} |`;
  const rLines = (data.rows || []).map((r) => `| ${data.headers.map((_, i) => escCell(r[i])).join(' | ')} |`);
  return [hLine, sLine, ...rLines].join('\n');
}

export function todoToMarkdown(data) {
  const lines = [];
  if (data?.title) lines.push(`### ${data.title}`);
  for (const it of data?.items || []) {
    lines.push(`- [${it.done ? 'x' : ' '}] ${it.text || ''}`);
  }
  return lines.join('\n');
}

function renderInlineMarkdown(escapedLine) {
  return escapedLine
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_\n]+)__/g, '<strong>$1</strong>')
    .replace(/(^|[^\*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
}

export function renderRichMarkdown(md = '') {
  const safe = escapeHtml(String(md || '').replace(/\r\n?/g, '\n'));
  const lines = safe.split('\n');
  const out = [];
  let listTag = null;

  const closeList = () => {
    if (listTag) {
      out.push(`</${listTag}>`);
      listTag = null;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line.trim()) {
      closeList();
      continue;
    }
    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      closeList();
      out.push('<hr>');
      continue;
    }
    const hM = /^\s*(#{1,4})\s+(.+)$/.exec(line);
    if (hM) {
      closeList();
      const lvl = hM[1].length;
      out.push(`<h${lvl}>${renderInlineMarkdown(hM[2])}</h${lvl}>`);
      continue;
    }
    const ulM = /^\s*[-*+]\s+(.+)$/.exec(line);
    if (ulM) {
      if (listTag !== 'ul') { closeList(); listTag = 'ul'; out.push('<ul>'); }
      out.push(`<li>${renderInlineMarkdown(ulM[1])}</li>`);
      continue;
    }
    const olM = /^\s*\d+\.\s+(.+)$/.exec(line);
    if (olM) {
      if (listTag !== 'ol') { closeList(); listTag = 'ol'; out.push('<ol>'); }
      out.push(`<li>${renderInlineMarkdown(olM[1])}</li>`);
      continue;
    }
    closeList();
    out.push(`<p>${renderInlineMarkdown(line)}</p>`);
  }
  closeList();
  return out.join('');
}

function visualUnits(str = '') {
  let u = 0;
  for (const ch of str) u += /[^\x00-\xff]/.test(ch) ? 1 : 0.56;
  return u;
}

export function estimateBlockSize(block) {
  if (!block) return { w: 280, h: 80 };
  if (block.type === 'table') {
    const { headers = [], rows = [] } = block.data || {};
    const cols = Math.max(1, headers.length);
    const colWidths = headers.map((h, ci) => {
      let maxU = visualUnits(h);
      for (const r of rows) maxU = Math.max(maxU, visualUnits(r[ci] || ''));
      return Math.max(76, Math.min(220, Math.ceil(maxU * 14 + 26)));
    });
    const w = Math.max(320, Math.min(820, colWidths.reduce((a, b) => a + b, 0) + 4));
    const h = Math.max(110, 42 + rows.length * 36 + 8);
    return { w, h };
  }
  if (block.type === 'todo') {
    const items = block.data?.items || [];
    const title = block.data?.title || '';
    const maxU = Math.max(visualUnits(title), ...items.map((it) => visualUnits(it.text)), 12);
    const w = Math.max(290, Math.min(460, Math.ceil(maxU * 15 + 78)));
    const h = Math.max(120, 56 + items.length * 34 + 38);
    return { w, h };
  }
  if (block.type === 'code') {
    const lines = String(block.data?.code || '').split('\n');
    const maxLen = Math.max(...lines.map((l) => l.length), 16);
    const w = Math.max(340, Math.min(680, Math.ceil(maxLen * 8.4 + 44)));
    const h = Math.max(100, 44 + lines.length * 21 + 24);
    return { w, h };
  }
  if (block.type === 'callout') {
    const lines = String(block.data?.text || '').split('\n');
    const maxU = Math.max(...lines.map(visualUnits), 14);
    const w = Math.max(320, Math.min(540, Math.ceil(maxU * 15 + 56)));
    const h = Math.max(96, 46 + lines.length * 24 + 20);
    return { w, h };
  }
  if (block.type === 'rich') {
    const lines = String(block.text || '').split('\n');
    const maxU = Math.max(...lines.map(visualUnits), 16);
    const w = Math.max(340, Math.min(580, Math.ceil(maxU * 15 + 48)));
    const h = Math.max(120, lines.length * 28 + 36);
    return { w, h };
  }
  const lines = String(block.text || '').split('\n');
  const maxU = Math.max(...lines.map((l) => visualUnits(l.replace(/\t/g, '    '))), 0);
  const w = Math.max(240, Math.min(640, Math.ceil(maxU * 20 + 28)));
  const h = Math.max(44, lines.length * 29 + 12);
  return { w, h };
}
