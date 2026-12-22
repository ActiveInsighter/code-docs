import { readFileSync } from 'node:fs';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  parseChapterHeading,
  createLearnClaudeCodeAdapter,
} from '../scripts/sync/adapters/learn-claude-code.mjs';
import { createGenericDocsAdapter } from '../scripts/sync/adapters/generic-docs.mjs';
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

describe('synced content in this repository', () => {
  const root = path.resolve(__dirname, '..');
  const registry = JSON.parse(readFileSync(path.join(root, 'sources.json'), 'utf8'));

  it('has a populated docs tree for every enabled source', () => {
    for (const source of registry.sources.filter((item: { enabled?: boolean }) => item.enabled !== false)) {
      const meta = JSON.parse(
        readFileSync(path.join(root, 'content', 'docs', source.id, 'meta.json'), 'utf8'),
      );
      expect(meta.root).toBe(true);
      expect(meta.pages[0]).toBe('index');
      expect(meta.pages.length).toBeGreaterThan(1);
      for (const slug of meta.pages) {
        const file = path.join(root, 'content', 'docs', source.id, `${slug}.mdx`);
        const content = readFileSync(file, 'utf8');
        expect(content.startsWith('---\n')).toBe(true);
        expect(content).not.toContain('<!--');
        expect(content).not.toMatch(/\]\((\.\.?\/|README)/);
      }
    }
  });

  it('records the upstream commit in .sync/state.json', () => {
    const state = JSON.parse(readFileSync(path.join(root, '.sync', 'state.json'), 'utf8'));
    for (const source of registry.sources.filter((item: { enabled?: boolean }) => item.enabled !== false)) {
      expect(state.sources[source.id]?.commit).toMatch(/^[0-9a-f]{40}$/iu);
      expect(state.sources[source.id]?.outputs.length).toBeGreaterThan(1);
    }
  });
});
