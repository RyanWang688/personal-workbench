import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NOTE_KIND,
  createBlock,
  createNoteDoc,
  createWelcomeNoteDoc,
  sanitizeInlineHtml,
  htmlToPlainText,
  detectMarkdownShortcut,
  extractWikiLinks,
  extractTags,
  buildDocTree,
  buildKnowledgeGraph,
  computeGraphLayout,
  searchNotes,
  docToMarkdown,
  markdownToBlocks,
  computeDocStats,
  encodeQuickNotePayload,
  parseQuickNoteHash,
} from '../notes-core.js';

test('createNoteDoc & sanitizeInlineHtml enforce structure and prevent XSS', () => {
  const doc = createNoteDoc({
    title: '架构笔记',
    tags: ['设计', '架构', '设计'],
    blocks: [createBlock('h1', '标题'), createBlock('todo', '测试任务', { done: true })],
  });
  assert.equal(doc.kind, NOTE_KIND);
  assert.deepEqual(doc.tags, ['设计', '架构']);
  assert.equal(doc.blocks.length, 2);

  const dirty = '<b onclick="alert(1)">加粗</b><script>evil()</script><mark style="color:red">高亮</mark><img src=x onerror=alert(2)>';
  const clean = sanitizeInlineHtml(dirty);
  assert.equal(clean.includes('<script>'), false);
  assert.equal(clean.includes('onclick'), false);
  assert.equal(clean.includes('onerror'), false);
  assert.ok(clean.includes('<b>加粗</b>'));
  assert.ok(clean.includes('<mark>高亮</mark>'));

  const welcome = createWelcomeNoteDoc('w1');
  assert.equal(welcome.id, 'w1');
  assert.ok(welcome.blocks.length >= 6);
});

test('detectMarkdownShortcut recognizes headings, lists, todos, quotes, code, and dividers', () => {
  assert.deepEqual(detectMarkdownShortcut('# 标题'), { type: 'h1', text: '标题' });
  assert.deepEqual(detectMarkdownShortcut('## 小节'), { type: 'h2', text: '小节' });
  assert.deepEqual(detectMarkdownShortcut('### 子节'), { type: 'h3', text: '子节' });
  assert.deepEqual(detectMarkdownShortcut('[] 买牛奶'), { type: 'todo', text: '买牛奶', done: false });
  assert.deepEqual(detectMarkdownShortcut('[x] 已完成'), { type: 'todo', text: '已完成', done: true });
  assert.deepEqual(detectMarkdownShortcut('- 列表项'), { type: 'ul', text: '列表项' });
  assert.deepEqual(detectMarkdownShortcut('1. 第一步'), { type: 'ol', text: '第一步' });
  assert.deepEqual(detectMarkdownShortcut('> 引用内容'), { type: 'quote', text: '引用内容' });
  assert.deepEqual(detectMarkdownShortcut('---'), { type: 'divider', text: '' });
  assert.deepEqual(detectMarkdownShortcut('```ts'), { type: 'code', text: 'ts' });
  assert.equal(detectMarkdownShortcut('普通句子'), null);
});

test('extractWikiLinks, extractTags, buildDocTree (with cycle guard), and Markdown round-trip', () => {
  const a = createNoteDoc({
    id: 'a',
    title: '系统架构',
    parentId: 'b',
    tags: ['系统'],
    blocks: [
      createBlock('h2', '关联模块'),
      createBlock('p', '参考 [[数据库设计]] 和 [[系统架构]]，标签 #前端 #性能优化'),
      createBlock('todo', '压测检查', { done: false }),
    ],
  });
  const b = createNoteDoc({
    id: 'b',
    title: '数据库设计',
    parentId: 'a', // deliberate cycle!
    blocks: [createBlock('p', '由 [[系统架构]] 驱动')],
  });

  assert.deepEqual(extractWikiLinks(a), ['数据库设计', '系统架构']);
  assert.deepEqual(extractTags(a), ['系统', '前端', '性能优化']);

  const tree = buildDocTree([a, b]);
  assert.equal(tree.length, 1); // cycles safely broken without infinite recursion
  assert.equal(tree[0].children.length, 1);

  const md = docToMarkdown(a);
  assert.ok(md.includes('# 系统架构'));
  assert.ok(md.includes('## 关联模块'));
  assert.ok(md.includes('- [ ] 压测检查'));

  const reparsed = markdownToBlocks('## 标题\n- [x] 完成\n> 引用\n```js\nconst x=1;\n```');
  assert.deepEqual(reparsed.map((x) => x.t), ['h2', 'todo', 'quote', 'code']);
  assert.equal(reparsed[1].done, true);
  assert.equal(reparsed[3].lang, 'js');

  const stats = computeDocStats(a);
  assert.equal(stats.todosTotal, 1);
  assert.equal(stats.todosDone, 0);
  assert.equal(stats.headings.length, 1);
  assert.ok(htmlToPlainText('<b>Hello</b>&nbsp;World').includes('Hello World'));
});

test('buildKnowledgeGraph resolves bidirectional backlinks, outlinks, and isolated nodes', () => {
  const n1 = createNoteDoc({ id: 'n1', title: 'Alpha', blocks: [createBlock('p', 'Links to [[Beta]] and [[MissingPage]]')] });
  const n2 = createNoteDoc({ id: 'n2', title: 'Beta', blocks: [createBlock('p', 'Back to [[alpha]]')] });
  const n3 = createNoteDoc({ id: 'n3', title: 'Gamma', blocks: [createBlock('p', 'Standalone note')] });

  const g = buildKnowledgeGraph([n1, n2, n3]);
  assert.equal(g.stats.nodeCount, 3);
  assert.equal(g.stats.edgeCount, 2);
  assert.equal(g.stats.isolatedCount, 1);
  assert.equal(g.backlinks.get('n2').length, 1);
  assert.equal(g.backlinks.get('n2')[0].id, 'n1');
  assert.equal(g.outlinks.get('n1').find((o) => o.title === 'MissingPage').exists, false);
});

test('stress benchmark: 2,000 notes + 10,000 wiki-links graph, search, and 2,000-block doc stay fast', () => {
  const docs = [];
  for (let i = 0; i < 2000; i++) {
    const l1 = (i + 1) % 2000;
    const l2 = (i + 7) % 2000;
    const l3 = (i + 31) % 2000;
    const l4 = (i + 97) % 2000;
    const l5 = (i + 211) % 2000;
    docs.push(createNoteDoc({
      id: `doc_${i}`,
      title: `Note_${i}`,
      tags: [`tag_${i % 20}`],
      parentId: i > 0 && i % 5 !== 0 ? `doc_${Math.floor(i / 5) * 5}` : null,
      blocks: [
        createBlock('h1', `Section ${i}`),
        createBlock('p', `Links: [[Note_${l1}]] [[Note_${l2}]] [[Note_${l3}]] [[Note_${l4}]] [[Note_${l5}]]`),
        createBlock('todo', `Task ${i}`, { done: i % 2 === 0 }),
      ],
    }));
  }

  const t0 = performance.now();
  const graph = buildKnowledgeGraph(docs);
  const layout = computeGraphLayout(graph, 1200, 800);
  const graphMs = performance.now() - t0;

  assert.equal(graph.stats.nodeCount, 2000);
  assert.equal(graph.stats.edgeCount, 10000);
  assert.equal(layout.size, 2000);
  assert.equal(graphMs < 350, true, `Expected graph + layout < 350ms for 2,000 notes / 10,000 edges, took ${graphMs.toFixed(1)}ms`);

  const t1 = performance.now();
  const hits = searchNotes(docs, 'Note_198', { limit: 50 });
  const searchMs = performance.now() - t1;
  assert.ok(hits.length > 0);
  assert.equal(searchMs < 80, true, `Expected search < 80ms for 2,000 notes, took ${searchMs.toFixed(1)}ms`);

  // Single mega-note with 2,000 blocks
  const megaBlocks = Array.from({ length: 2000 }, (_, k) =>
    createBlock(k % 10 === 0 ? 'h2' : k % 3 === 0 ? 'todo' : 'p', `Block ${k} linking [[Note_${k % 50}]]`, { done: k % 2 === 0 }),
  );
  const megaDoc = createNoteDoc({ id: 'mega', title: 'MegaDoc', blocks: megaBlocks });
  const t2 = performance.now();
  const links = extractWikiLinks(megaDoc);
  const stats = computeDocStats(megaDoc);
  const md = docToMarkdown(megaDoc);
  const megaMs = performance.now() - t2;

  assert.equal(links.length, 50);
  assert.equal(stats.blocks, 2000);
  assert.ok(md.length > 20000);
  assert.equal(megaMs < 120, true, `Expected 2,000-block stats + md + links < 120ms, took ${megaMs.toFixed(1)}ms`);
});

test('encodeQuickNotePayload & parseQuickNoteHash handle Unicode payloads, #qn=new, and invalid hashes', () => {
  assert.deepEqual(parseQuickNoteHash('#qn=new'), { mode: 'new' });
  assert.equal(parseQuickNoteHash('#v=123&room=abc'), null);
  assert.equal(parseQuickNoteHash('#qn=%%%invalid%%%'), null);

  const encoded = encodeQuickNotePayload({
    title: 'Chrome 灵感摘录 ✨',
    body: '- [ ] 阅读体验优化\n> 摘自技术文章',
    tags: ['#设计', 'UIUX'],
    sourceUrl: 'https://example.com/article?id=1',
    sourceTitle: 'Design Systems',
    appendTo: '方寸笔记 · 使用指南',
  });
  const decoded = parseQuickNoteHash(`#qn=${encoded}`);
  assert.equal(decoded.mode, 'create');
  assert.equal(decoded.title, 'Chrome 灵感摘录 ✨');
  assert.equal(decoded.body, '- [ ] 阅读体验优化\n> 摘自技术文章');
  assert.deepEqual(decoded.tags, ['设计', 'UIUX']);
  assert.equal(decoded.sourceUrl, 'https://example.com/article?id=1');
  assert.equal(decoded.sourceTitle, 'Design Systems');
  assert.equal(decoded.appendTo, '方寸笔记 · 使用指南');
});
