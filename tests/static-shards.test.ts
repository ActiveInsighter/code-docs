import { expect, it } from 'vitest';
import { shardParams } from '../lib/static-shards';

it('partitions every route exactly once, including Unicode paths', () => {
  const pages = ['z', 'a', '测试', 'b', '%20'].map(name => ({ slug: ['topic', name] }));
  const merged = [0, 1, 2].flatMap(i => shardParams(i % 2 ? pages.toReversed() : pages, 3, i));
  expect(merged).toHaveLength(pages.length);
  expect(new Set(merged)).toEqual(new Set(pages));
  expect(() => shardParams(pages, 2, 2)).toThrow();
});
