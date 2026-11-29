import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WIDGET_TYPES,
  isWidgetType,
  decodeHtmlEntities,
  htmlToBlocks,
  parseMarkdownBlocks,
  parseClipboard,
  tableToMarkdown,
  todoToMarkdown,
  renderRichMarkdown,
  estimateBlockSize,
} from '../rich-paste.js';

test('isWidgetType identifies structured canvas widget types', () => {
  for (const t of ['table', 'todo', 'code', 'callout', 'rich']) {
    assert.equal(WIDGET_TYPES.has(t), true);
    assert.equal(isWidgetType(t), true);
  }
  assert.equal(isWidgetType('text'), false);
  assert.equal(isWidgetType('sticky'), false);
});

test('parseClipboard parses ChatGPT HTML tables with alignments and entities', () => {
  const html = `<!--StartFragment-->
    <table>
      <thead>
        <tr><th align="left">模块</th><th align="center">优先级</th><th align="right">工时</th></tr>
      </thead>
      <tbody>
        <tr><td>Shop &amp; Search</td><td align="center">P0</td><td align="right">3d</td></tr>
        <tr><td>Gift &lt;Finder&gt;</td><td align="center">P1</td><td align="right">2d</td></tr>
      </tbody>
    </table>
  <!--EndFragment-->`;
  const blocks = parseClipboard('fallback', html);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, 'table');
  assert.deepEqual(blocks[0].data.headers, ['模块', '优先级', '工时']);
  assert.deepEqual(blocks[0].data.aligns, ['left', 'center', 'right']);
  assert.deepEqual(blocks[0].data.rows, [
    ['Shop & Search', 'P0', '3d'],
    ['Gift <Finder>', 'P1', '2d'],
  ]);
});

test('parseClipboard parses Markdown pipe tables and serializes cleanly via tableToMarkdown', () => {
  const md = [
    '| 功能 | 说明 | 权重 |',
    '| :--- | :---: | ---: |',
    '| Wishlist | 收藏玩偶 | 100 |',
    '| Find My ISO | 寻找稀有款 | 90 |',
  ].join('\n');
  const blocks = parseClipboard(md, '');
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, 'table');
  assert.deepEqual(blocks[0].data.aligns, ['left', 'center', 'right']);
  assert.deepEqual(blocks[0].data.headers, ['功能', '说明', '权重']);
  assert.equal(blocks[0].data.rows.length, 2);

  const roundTrip = tableToMarkdown(blocks[0].data);
  assert.ok(roundTrip.includes('| --- | :---: | ---: |'));
  assert.ok(roundTrip.includes('| Wishlist | 收藏玩偶 | 100 |'));
});

test('parseClipboard detects multi-row TSV data as a table', () => {
  const tsv = [
    'Shop\t全部商品及分类\t必须',
    'Gift Finder\t个性化礼物推荐助手\t必须',
    'Wishlist\t收藏心仪的玩偶\t必须',
  ].join('\n');
  const blocks = parseClipboard(tsv, '');
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, 'table');
  assert.deepEqual(blocks[0].data.headers, ['Shop', '全部商品及分类', '必须']);
  assert.equal(blocks[0].data.rows.length, 2);
});

test('parseClipboard parses Markdown & Unicode todo checklists with preceding heading as title', () => {
  const md = [
    '### 上线前清单',
    '- [ ] 需求评审',
    '* [x] 原型设计',
    '1. [X] 接口联调',
    '☐ 灰度验证',
    '✅ 性能压测',
  ].join('\n');
  const blocks = parseClipboard(md, '');
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, 'todo');
  assert.equal(blocks[0].data.title, '上线前清单');
  assert.deepEqual(blocks[0].data.items, [
    { done: false, text: '需求评审' },
    { done: true, text: '原型设计' },
    { done: true, text: '接口联调' },
    { done: false, text: '灰度验证' },
    { done: true, text: '性能压测' },
  ]);

  const serialized = todoToMarkdown(blocks[0].data);
  assert.ok(serialized.startsWith('### 上线前清单\n- [ ] 需求评审\n- [x] 原型设计'));
});

test('parseClipboard parses HTML checkbox lists as todo checklists', () => {
  const html = `
    <h3>验收清单</h3>
    <ul>
      <li><input type="checkbox" checked /> 完成表头渲染</li>
      <li><input type="checkbox" /> 支持双击编辑</li>
    </ul>
  `;
  const blocks = htmlToBlocks(html);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, 'todo');
  assert.equal(blocks[0].data.title, '验收清单');
  assert.deepEqual(blocks[0].data.items, [
    { text: '完成表头渲染', done: true },
    { text: '支持双击编辑', done: false },
  ]);
});

test('parseClipboard parses fenced code blocks and HTML <pre><code> blocks', () => {
  const md = '```python\ndef hello(name):\n    return f"hi {name}"\n```';
  const b1 = parseClipboard(md, '');
  assert.equal(b1.length, 1);
  assert.equal(b1[0].type, 'code');
  assert.equal(b1[0].data.lang, 'python');
  assert.equal(b1[0].data.code, 'def hello(name):\n    return f"hi {name}"');

  const html = '<pre><code class="language-js">const x = a &amp;&amp; b &lt; 3;</code></pre>';
  const b2 = parseClipboard('fallback', html);
  assert.equal(b2.length, 1);
  assert.equal(b2[0].type, 'code');
  assert.equal(b2[0].data.lang, 'js');
  assert.equal(b2[0].data.code, 'const x = a && b < 3;');
});

test('parseClipboard parses callouts and blockquotes', () => {
  const tip = '> [!TIP] 快捷键 Ctrl+V 可以直接粘贴表格';
  const b1 = parseClipboard(tip, '');
  assert.equal(b1.length, 1);
  assert.equal(b1[0].type, 'callout');
  assert.equal(b1[0].data.kind, 'tip');
  assert.equal(b1[0].data.title, '提示');
  assert.equal(b1[0].data.text, '快捷键 Ctrl+V 可以直接粘贴表格');

  const quote = '> 第一行引用\n> 第二行引用';
  const b2 = parseClipboard(quote, '');
  assert.equal(b2[0].type, 'callout');
  assert.equal(b2[0].data.kind, 'quote');
  assert.equal(b2[0].data.text, '第一行引用\n第二行引用');
});

test('parseClipboard classifies rich Markdown vs plain text and escapes XSS in renderRichMarkdown', () => {
  const richMd = [
    '# 发布说明',
    '- **前端**: 支持 `Ctrl+V` 智能识别',
    '- *后端*: 同步保存并实时协作',
  ].join('\n');
  const rBlocks = parseClipboard(richMd, '');
  assert.equal(rBlocks.length, 1);
  assert.equal(rBlocks[0].type, 'rich');

  const rendered = renderRichMarkdown('# <script>alert(1)</script>\n- **bold** & `code`');
  assert.equal(rendered.includes('<script>'), false);
  assert.ok(rendered.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(rendered.includes('<strong>bold</strong>'));
  assert.ok(rendered.includes('<code>code</code>'));

  const plainSingle = parseClipboard('今天下午三点开会', '');
  assert.equal(plainSingle.length, 1);
  assert.equal(plainSingle[0].type, 'text');

  const plainParagraph = parseClipboard('第一行普通文本\n第二行普通补充说明', '');
  assert.equal(plainParagraph.length, 1);
  assert.equal(plainParagraph[0].type, 'text');
});

test('parseMarkdownBlocks splits mixed ChatGPT response into distinct ordered blocks', () => {
  const mixed = [
    '| 阶段 | 负责人 |',
    '| --- | --- |',
    '| 设计 | Alice |',
    '',
    '### 跟进事项',
    '- [ ] 确认视觉稿',
    '- [x] 拉齐排期',
    '',
    '```bash',
    'npm run build',
    '```',
  ].join('\n');
  const blocks = parseMarkdownBlocks(mixed);
  assert.deepEqual(blocks.map((b) => b.type), ['table', 'todo', 'code']);
  assert.equal(blocks[1].data.title, '跟进事项');
  assert.equal(blocks[2].data.lang, 'bash');

  for (const b of blocks) {
    const sz = estimateBlockSize(b);
    assert.ok(sz.w > 100 && sz.h > 40);
  }
  assert.equal(decodeHtmlEntities('A &amp; B &nbsp; C'), 'A & B   C');
});
