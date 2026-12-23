/** Assign each URL to exactly one runner, even if enumeration order varies. */
export function shardParams<T extends { slug?: string[] }>(pages: T[], count: number, index: number) {
  if (!Number.isInteger(count) || count < 1 || !Number.isInteger(index) || index < 0 || index >= count) {
    throw new Error(`Invalid shard ${index}/${count}`);
  }
  if (count === 1) return pages;
  const sorted = pages.map(page => ({ page, key: page.slug?.join('/') ?? '' }))
    .sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  return sorted.filter((_, position) => position % count === index).map(item => item.page);
}
