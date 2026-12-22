import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  parseChapterHeading,
  createLearnClaudeCodeAdapter,
} from '../scripts/sync/adapters/learn-claude-code.mjs';
import { createGenericDocsAdapter } from '../scripts/sync/adapters/generic-docs.mjs';
import { createJavaScriptInfoAdapter } from '../scripts/sync/adapters/javascript-info.mjs';
import { rewriteMarkdownLinks } from '../scripts/sync/lib.mjs';

const tempDirs: string[] = [];

async function makeRepo(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'code-docs-sync-'));
  tempDirs.push(root);
  for (const [relative, content] of Object.entries(files)) {
    const target = path.join(root, relative);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content);
  }
  return root;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

describe('parseChapterHeading', () => {
  it.each([
    ['s01: Agent Loop — 一个循环就够了', 's01: Agent Loop', '一个循环就够了'],
    ['s08: Context Compact：上下文总会满，先整理，再总结', 's08: Context Compact', '上下文总会满，先整理，再总结'],
    ['s17: Goal Loop：模型提出停止，独立判断器决定是否继续', 's17: Goal Loop', '模型提出停止，独立判断器决定是否继续'],
    ['s05: TodoWrite — 没有计划的 Agent，做着做着就偏了', 's05: TodoWrite', '没有计划的 Agent，做着做着就偏了'],
  ])('splits %s', (heading, title, description) => {
    expect(parseChapterHeading(heading)).toEqual({ title, description });
  });
});

describe('learn-claude-code adapter', () => {
  it('maps chapters, images and links to site routes and pinned upstream URLs', async () => {
    const repoRoot = await makeRepo({
      'README-zh.md': [
        '# Learn Claude Code -- 真正的 Agent Harness 工程',
        '',
        '[English](./README.md) | [中文](./README-zh.md) | [日本語](./README-ja.md)',
        '',
        '| [s01](./s01_agent_loop/) | Agent Loop |',
        '| [s02](./s02_tool_use/) | Tool Use |',
        '<!-- translation-sync -->',
        '',
      ].join('\n'),
      'README.md': '# Learn Claude Code\n',
      'README-ja.md': '# Learn Claude Code JA\n',
      's01_agent_loop/README.zh.md': [
        '# s01: Agent Loop — 一个循环就够了',
        '',
        '[English](README.md) · [中文](README.zh.md)',
        '',
        '`s01` → [s02](../s02_tool_use/) → s03',
        '',
        '![Agent Loop](images/agent-loop.svg)',
        '',
        '```python',
        'url = "../s02_tool_use/"',
        '```',
        '',
        '<!-- translation-sync: zh@v1 -->',
        '',
      ].join('\n'),
      's01_agent_loop/README.md': '# English\n',
      's01_agent_loop/README.ja.md': '# Japanese\n',
      's01_agent_loop/code.py': 'print("hi")\n',
      's01_agent_loop/images/agent-loop.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
      's01_agent_loop/images/unused.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
      's02_tool_use/README.zh.md': [
        '# s02: Tool Use — 多加一个工具，只加一行',
        '',
        '← [s01](../s01_agent_loop/) · [源码](../s01_agent_loop/code.py)',
        '',
        '![Dispatch](images/dispatch.svg)',
        '',
      ].join('\n'),
      's02_tool_use/README.md': '# English\n',
      's02_tool_use/code.py': 'print("tool")\n',
      's02_tool_use/images/dispatch.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
      'agents/legacy.py': 'pass\n',
    });

    const source = {
      id: 'learn-claude-code',
      title: 'Learn Claude Code',
      description: 'desc',
      repo: 'shareAI-lab/learn-claude-code',
      ref: 'main',
      adapter: 'learn-claude-code',
      enabled: true,
    };
    const result = await createLearnClaudeCodeAdapter().generate({
      source,
      repoRoot,
      commit: 'abcdef1234567890',
    });

    expect(result.pages.map((page: { slug: string }) => page.slug)).toEqual([
      'index',
      's01-agent-loop',
      's02-tool-use',
    ]);

    const [intro, s01, s02] = result.pages;
    expect(intro.title).toBe('导读：真正的 Agent Harness 工程');
    expect(intro.body).toContain('[s01](/docs/learn-claude-code/s01-agent-loop)');
    expect(intro.body).toContain('[s02](/docs/learn-claude-code/s02-tool-use)');
    expect(intro.body).toContain(
      'https://github.com/shareAI-lab/learn-claude-code/blob/abcdef1234567890/README.md',
    );
    expect(intro.body).toContain('[中文](/docs/learn-claude-code)');
    expect(intro.body).not.toContain('<!--');
    expect(intro.upstream).toContain('/blob/abcdef1234567890/README-zh.md');

    expect(s01.title).toBe('s01: Agent Loop');
    expect(s01.description).toBe('一个循环就够了');
    expect(s01.body).toContain('[s02](/docs/learn-claude-code/s02-tool-use)');
    expect(s01.body).toContain(
      '![Agent Loop](/images/learn-claude-code/s01-agent-loop/agent-loop.svg)',
    );
    // Fenced code is never rewritten.
    expect(s01.body).toContain('url = "../s02_tool_use/"');
    expect(s01.body).toContain(
      'https://github.com/shareAI-lab/learn-claude-code/blob/abcdef1234567890/s01_agent_loop/README.md',
    );

    expect(s02.body).toContain('[源码](https://github.com/shareAI-lab/learn-claude-code/blob/abcdef1234567890/s01_agent_loop/code.py)');
    expect(s02.body).toContain(
      '![Dispatch](/images/learn-claude-code/s02-tool-use/dispatch.svg)',
    );

    const assetPaths = result.assets.map((asset: { outputPath: string }) => asset.outputPath).sort();
    expect(assetPaths).toEqual([
      'images/learn-claude-code/s01-agent-loop/agent-loop.svg',
      'images/learn-claude-code/s02-tool-use/dispatch.svg',
    ]);
  });
});

describe('generic-docs adapter', () => {
  it('flattens docs markdown, copies images and points unsynced files upstream', async () => {
    const repoRoot = await makeRepo({
      'README.zh.md': '# Demo 教程\n\n先读 [入门](docs/zh/01-intro.md)。\n',
      'docs/zh/01-intro.md': '# 入门\n\n![图](images/a.svg)\n\n下一步 [进阶](02-advanced.md)。\n',
      'docs/zh/02-advanced.md': '# 进阶\n\n返回 [GitHub 源码](../code.py)。\n',
      'docs/zh/images/a.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
      'docs/code.py': 'print(1)\n',
    });
    const source = {
      id: 'demo',
      title: 'Demo',
      description: '演示教程',
      repo: 'example/demo',
      ref: 'main',
      adapter: 'generic-docs',
      enabled: true,
      options: { intro: 'README.zh.md', docsDir: 'docs/zh' },
    };
    const result = await createGenericDocsAdapter().generate({
      source,
      repoRoot,
      commit: '1234567890abcdef',
    });
    expect(result.pages.map((page: { slug: string }) => page.slug)).toEqual([
      'index',
      '01-intro',
      '02-advanced',
    ]);
    const [, intro, advanced] = result.pages;
    expect(intro.title).toBe('入门');
    expect(intro.body).toContain('![图](/images/demo/docs/zh/images/a.svg)');
    expect(intro.body).toContain('[进阶](/docs/demo/02-advanced)');
    expect(advanced.body).toContain(
      '[GitHub 源码](https://github.com/example/demo/blob/1234567890abcdef/docs/code.py)',
    );
    expect(result.pages[0].body).toContain('[入门](/docs/demo/01-intro)');
    expect(result.assets).toHaveLength(1);
  });
});

describe('rewriteMarkdownLinks', () => {
  it('keeps autolinks and external links intact and handles definitions', () => {
    const source = [
      '<https://example.com/a>',
      '[ext](https://example.com)',
      '![img](images/x.svg)',
      '[ref]: ./guide.md',
      '',
    ].join('\n');
    const output = rewriteMarkdownLinks(source, {
      resolveImage: (value: string) => value.replace('images/', '/assets/'),
      resolveLink: (value: string) => value.replace('./guide.md', '/docs/guide'),
    });
    expect(output).toContain('<https://example.com/a>');
    expect(output).toContain('[ext](https://example.com)');
    expect(output).toContain('![img](/assets/x.svg)');
    expect(output).toContain('[ref]: </docs/guide>');
  });
});

describe('javascript-info adapter', () => {
  it('builds the nested part/category/article tree with tasks, demos and rewritten links', async () => {
    const repoRoot = await makeRepo({
      '1-js/index.md': '# JavaScript 编程语言\n\n本部分介绍语言本身。\n',
      '1-js/01-basics/index.md': '# 基础\n\n从这里开始。\n',
      '1-js/01-basics/01-demo/article.md': [
        '# 示例文章',
        '',
        '开头段落，先读 [下一节](../02-other/article.md) 和 <info:other>。',
        '',
        '外部参考 [数组](mdn:js/Array)，图片：',
        '',
        '![图](pic.svg)',
        '',
        '```smart header="小提示"',
        '',
        '正文里的 `{a: 1}` 与 <code>x &lt; y</code>。',
        '',
        '```',
        '',
        '```js run',
        '*!*',
        'let a = 1;',
        '*/!*',
        '```',
        '',
      ].join('\n'),
      '1-js/01-basics/01-demo/pic.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
      '1-js/01-basics/01-demo/1-task/task.md': [
        'importance: 5',
        '',
        '---',
        '',
        '# 动手试试',
        '',
        '创建一个页面并显示消息。',
        '',
        '[demo src="solution"]',
        '',
      ].join('\n'),
      '1-js/01-basics/01-demo/1-task/solution.md': '[html src="index.html"]\n',
      '1-js/01-basics/01-demo/1-task/index.html': '<script>alert("hi")</script>\n',
      '1-js/01-basics/01-demo/1-task/solution.view/index.html': '<script>alert("hi")</script>\n',
      '1-js/01-basics/02-other/article.md': [
        '# 另一篇',
        '',
        '回到 [示例](info:demo)，博客根链接 [UI](/ui)。',
        '',
        '```compare plus="新写法" minus="旧写法"',
        '+ 更清楚',
        '+ 更短',
        '- 啰嗦',
        '```',
        '',
      ].join('\n'),
    });

    const source = {
      id: 'javascript-info',
      title: 'JS 教程',
      description: '描述',
      repo: 'example/js-tutorial',
      ref: 'main',
      adapter: 'javascript-info',
      enabled: true,
    };
    const result = await createJavaScriptInfoAdapter().generate({
      source,
      repoRoot,
      commit: 'abcdef1234567890',
    });

    const slugs = result.pages.map((page: { slug: string }) => page.slug);
    expect(slugs).toEqual([
      'index',
      'js/index',
      'js/basics/index',
      'js/basics/demo',
      'js/basics/other',
    ]);

    const resultMetas = result.metas ?? [];
    const metaPaths = resultMetas.map((meta: { path: string }) => meta.path).sort();
    expect(metaPaths).toEqual(['', 'js', 'js/basics']);
    const rootMeta = resultMetas.find((meta: { path: string }) => meta.path === '')!;
    expect(rootMeta.meta.root).toBe(true);
    expect(rootMeta.meta.pages).toEqual(['index', 'js']);

    const demo = result.pages.find((page: { slug: string }) => page.slug === 'js/basics/demo')!;
    expect(demo.title).toBe('示例文章');
    expect(demo.description).toBe('JavaScript 编程语言 · 基础 · 示例文章');
    expect(demo.body).toContain('[下一节](/docs/javascript-info/js/basics/other)');
    expect(demo.body).toContain('[另一篇](/docs/javascript-info/js/basics/other)');
    expect(demo.body).toContain('[数组](https://developer.mozilla.org/zh-CN/docs/Web/JavaScript/Reference/Global_Objects/Array)');
    expect(demo.body).toContain('![图](/images/javascript-info/js/basics/demo/pic.svg)');
    expect(demo.body).toContain('<Callout type="info" title="小提示">');
    expect(demo.body).toContain('`{a: 1}`');
    expect(demo.body).toContain('<code>x &lt; y</code>');
    expect(demo.body).toContain('```js\nlet a = 1;\n```');
    expect(demo.body).not.toContain('*!*');
    expect(demo.body).not.toContain('<!--');

    // Task + solution + generated sandbox demo.
    expect(demo.body).toContain('## 练习');
    expect(demo.body).toContain('<Task title="动手试试" importance={5}>');
    expect(demo.body).toContain('<iframe src="/demos/javascript-info/js/basics/demo/1-task/solution.view/index.html"');
    expect(demo.body).toContain('<Solution>');
    expect(demo.body).toContain('<script>alert("hi")</script>');
    expect(demo.body).toContain('</Solution>');

    const other = result.pages.find((page: { slug: string }) => page.slug === 'js/basics/other')!;
    expect(other.body).toContain('[示例](/docs/javascript-info/js/basics/demo)');
    expect(other.body).toContain('[UI](https://zh.javascript.info/ui)');
    expect(other.body).toContain('<Callout type="success" title="新写法">');
    expect(other.body).toContain('<Callout type="warning" title="旧写法">');
    expect(other.body).toContain('- 更清楚');

    const assetPaths = result.assets.map((asset: { outputPath: string }) => asset.outputPath).sort();
    expect(assetPaths).toContain('images/javascript-info/js/basics/demo/pic.svg');
    expect(assetPaths).toContain('demos/javascript-info/js/basics/demo/1-task/solution.view/index.html');
  });
});

describe('synced content in this repository', () => {
  const root = path.resolve(__dirname, '..');
  const registry = JSON.parse(readFileSync(path.join(root, 'sources.json'), 'utf8'));
  const enabled = registry.sources.filter((item: { enabled?: boolean }) => item.enabled !== false);

  function walkFolder(folderAbs: string, checked: { pages: number }) {
    const meta = JSON.parse(readFileSync(path.join(folderAbs, 'meta.json'), 'utf8'));
    expect(Array.isArray(meta.pages)).toBe(true);
    for (const entry of meta.pages) {
      if (entry === 'index') {
        const indexFile = path.join(folderAbs, 'index.mdx');
        if (!existsSync(indexFile)) continue;
        const content = readFileSync(indexFile, 'utf8');
        expect(content.startsWith('---\n')).toBe(true);
        expect(content).toContain('title:');
        expect(content).toContain('upstream:');
        checked.pages += 1;
        continue;
      }
      const pageFile = path.join(folderAbs, `${entry}.mdx`);
      const folderPath = path.join(folderAbs, entry);
      if (existsSync(pageFile)) {
        const content = readFileSync(pageFile, 'utf8');
        expect(content.startsWith('---\n')).toBe(true);
        expect(content).toContain('title:');
        expect(content).toContain('upstream:');
        checked.pages += 1;
      } else if (existsSync(path.join(folderPath, 'meta.json'))) {
        walkFolder(folderPath, checked);
      } else {
        throw new Error(`meta.json page "${entry}" does not resolve under ${folderAbs}`);
      }
    }
  }

  it('has a populated, navigable docs tree for every enabled source', () => {
    for (const source of enabled) {
      const rootDir = path.join(root, 'content', 'docs', source.id);
      const rootMeta = JSON.parse(readFileSync(path.join(rootDir, 'meta.json'), 'utf8'));
      expect(rootMeta.root).toBe(true);
      expect(rootMeta.pages[0]).toBe('index');
      expect(existsSync(path.join(rootDir, 'index.mdx'))).toBe(true);
      const checked = { pages: 0 };
      walkFolder(rootDir, checked);
      expect(checked.pages).toBeGreaterThan(1);
    }
  });

  it('ships the 现代 JavaScript 教程 tree with all nine parts', () => {
    const dir = path.join(root, 'content', 'docs', 'javascript-info');
    const parts = readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory());
    expect(parts.map((entry) => entry.name).sort()).toEqual([
      'animation',
      'binary',
      'data-storage',
      'frames-and-windows',
      'js',
      'network',
      'regular-expressions',
      'ui',
      'web-components',
    ]);
    const jsMeta = JSON.parse(readFileSync(path.join(dir, 'js', 'meta.json'), 'utf8'));
    expect(jsMeta.title).toBe('JavaScript 编程语言');
    expect(jsMeta.pages[0]).toBe('index');
  });

  it('records the upstream commit in .sync/state.json', () => {
    const state = JSON.parse(readFileSync(path.join(root, '.sync', 'state.json'), 'utf8'));
    for (const source of enabled) {
      const entry = state.sources[source.id];
      expect(entry?.commit).toMatch(/^([0-9a-f]{40}|local)$/iu);
      expect(entry?.outputs.length).toBeGreaterThan(1);
    }
  });
});
