import type { Node, Root } from 'fumadocs-core/page-tree';
import type { SortedResult } from 'fumadocs-core/search';

// A full title should remain reachable even if the Bloom router selects other
// categories, or body matches arrive later and displace the original results.
export function exactTitles(tree: Root | null, query: string): SortedResult[] {
  if (!tree) return [];
  const normalized = query.trim().toLowerCase();
  const found = new Map<string, SortedResult>();
  function visit(node: Node) {
    if (node.type === 'folder') {
      if (node.index) visit(node.index);
      node.children.forEach(visit);
    } else if (node.type === 'page' && !node.external && typeof node.name === 'string'
      && node.name.trim().toLowerCase() === normalized) {
      found.set(node.url, { id: node.url, url: node.url, type: 'page', content: node.name });
    }
  }
  tree.children.forEach(visit);
  return Array.from(found.values());
}
