import { describe, expect, it } from 'vitest';
import { selectSourceTree } from '../lib/docs-tree';

function page(name: string, url: string) {
  return { type: 'page' as const, name, url };
}

function rootFolder(id: string, title: string) {
  return {
    type: 'folder' as const,
    root: true,
    name: title,
    $ref: { folder: id },
    index: page(title, `/docs/${id}`),
    children: [page(`${title} 1`, `/docs/${id}/one`), page(`${title} 2`, `/docs/${id}/two`)],
  };
}

const tree = {
  name: 'root',
  children: [rootFolder('alpha', 'Alpha'), rootFolder('beta', 'Beta')],
} as unknown as Parameters<typeof selectSourceTree>[0];

describe('selectSourceTree', () => {
  it('keeps only the active source children while preserving sidebar tabs', () => {
    const selected = selectSourceTree(tree, 'beta');
    expect(selected.children).toHaveLength(2);
    expect((selected.children[0] as { children: unknown[] }).children).toEqual([]);
    expect((selected.children[1] as { children: unknown[] }).children).toHaveLength(2);
    // Inactive tab metadata stays intact for the source switcher.
    expect(selected.children[0]).toMatchObject({ name: 'Alpha', index: { url: '/docs/alpha' } });
  });

  it('falls back to the first root folder when no source id is present', () => {
    const selected = selectSourceTree(tree, undefined);
    expect((selected.children[0] as { children: unknown[] }).children).toHaveLength(2);
    expect((selected.children[1] as { children: unknown[] }).children).toEqual([]);
  });
});
