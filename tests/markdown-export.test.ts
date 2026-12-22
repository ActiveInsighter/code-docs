import { describe, expect, it } from 'vitest';
import {
  androidMarkdownVersion,
  renderAndroidMarkdown,
  renderStaticMarkdown,
  stripMdxRuntimeSyntax,
} from '../lib/markdown-export.mjs';

describe('Markdown export for Android and downloads', () => {
  it('advertises a stable Android format version', () => {
    expect(androidMarkdownVersion).toBe(2);
  });

  it('renders static markdown with a title/url heading and absolute images', async () => {
    const source = [
      '---',
      'title: 示例',
      'description: 说明',
      '---',
      '',
      '# 示例',
      '',
      '正文与 ![图](/images/demo/a.svg)。',
      '',
      '```md',
      '![code](/images/keep.svg)',
      '```',
      '',
    ].join('\n');
    const result = await renderStaticMarkdown(source, {
      title: '示例',
      url: '/docs/demo/example',
    });
    expect(result.startsWith('# 示例 (/docs/demo/example)\n\n')).toBe(true);
    // The duplicated leading H1 is removed.
    expect(result.match(/^# 示例$/gm)).toBeNull();
    expect(result).toContain('![图](<https://code.any1.tech/images/demo/a.svg>)');
    // Code fences are untouched.
    expect(result).toContain('![code](/images/keep.svg)');
    expect(result).not.toContain('title: 示例');
  });

  it('renders Android markdown with one leading H1 and root-relative images', () => {
    const source = [
      '---',
      'title: 示例',
      '---',
      '',
      '## 问题',
      '',
      '看图：![图](/images/demo/a.svg)',
      '',
      '相对链接 [下一章](./02-next/) 与 [文件](../code.py)。',
      '',
    ].join('\n');
    const result = renderAndroidMarkdown(source, {
      title: '示例',
      sourcePath: '01-start.mdx',
    });
    expect(result.startsWith('# 示例\n\n## 问题')).toBe(true);
    expect(result.match(/^# 示例$/gm)).toHaveLength(1);
    expect(result).toContain('![图](/images/demo/a.svg)');
    expect(result).toContain('[下一章](/docs/02-next)');
    expect(result).toContain('[文件](../code.py)');
  });

  it('keeps existing H1 titles and passes through ::: containers and fences', () => {
    const source = [
      '# 自带标题',
      '',
      ':::info 提示',
      '',
      '内容',
      '',
      ':::',
      '',
      '~~~md',
      ':::warning 保留示例',
      '~~~',
      '',
    ].join('\n');
    const result = renderAndroidMarkdown(source, { title: '忽略标题' });
    expect(result.startsWith('# 自带标题\n')).toBe(true);
    expect(result).not.toContain('# 忽略标题');
    expect(result).toContain(':::info 提示');
    expect(result).toContain('~~~md\n:::warning 保留示例\n~~~');
  });

  it('turns tutorial tasks, answers, callouts and demo iframes into readable Markdown', async () => {
    const source = [
      '---',
      'title: 练习页',
      '---',
      '',
      '<Callout type="info" title="小提示">',
      '',
      '注意 `{a: 1}`。',
      '',
      '</Callout>',
      '',
      '<Task title="&quot;for&quot; 循环" importance={5}>',
      '',
      '题目正文。',
      '',
      '<iframe src="/demos/javascript-info/demo/solution.view/index.html" title="交互示例" height={220} loading="lazy" className="tutorial-demo" />',
      '',
      '<Solution>',
      '',
      '答案正文。',
      '',
      '</Solution>',
      '</Task>',
      '',
    ].join('\n');
    const md = await renderStaticMarkdown(source, { title: '练习页', url: '/docs/javascript-info/demo' });
    expect(md).toContain('**小提示**');
    expect(md).toContain('### "for" 循环');
    expect(md).toContain('[交互示例](https://code.any1.tech/demos/javascript-info/demo/solution.view/index.html)');
    expect(md).toContain('**参考答案**');
    expect(md).toContain('答案正文。');
    expect(md).not.toContain('<Task');
    expect(md).not.toContain('<iframe');
  });

  it('strips MDX wrapper tags and comments while keeping inner markdown', () => {
    const source = [
      '<!-- note -->',
      'import Foo from "./foo"',
      '',
      '<Callout type="info">',
      '',
      '保留 **正文**。',
      '',
      '</Callout>',
      '',
      '## 标题 [!toc]',
      '',
      '<!-- 代码里的注释 -->',
      '```html',
      '<!-- keep -->',
      '```',
      '',
    ].join('\n');
    const result = stripMdxRuntimeSyntax(source);
    expect(result).not.toContain('<Callout');
    expect(result).not.toContain('import Foo');
    expect(result).not.toContain('<!-- note -->');
    expect(result).toContain('保留 **正文**。');
    expect(result).toContain('## 标题');
    expect(result).not.toContain('[!toc]');
    expect(result).toContain('<!-- keep -->');
  });
});
