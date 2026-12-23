import { expect, it } from 'vitest';
import { exactTitles } from '../lib/title-search';

it('finds an exact mixed-language title in nested indexes without duplicate links', () => {
  const page = { type: 'page' as const, url: '/docs/python/01', name: '初识Python' };
  const tree = { name: 'Root', children: [
    { type: 'folder' as const, name: 'Python', index: page, children: [page] },
    { ...page, url: 'https://example.org', external: true },
  ] };
  expect(exactTitles(tree, ' 初识python ')).toEqual([
    { type: 'page', id: page.url, url: page.url, content: page.name },
  ]);
  expect(exactTitles(tree, 'Python')).toEqual([]);
  expect(exactTitles(null, page.name)).toEqual([]);
});
