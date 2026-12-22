import type * as PageTree from 'fumadocs-core/page-tree';

/**
 * Keep the full page tree for the active tutorial source only, and strip
 * fields the sidebar does not need.
 *
 * The docs layout is a client component, so its `tree` prop is serialized into
 * every page's RSC payload. Passing the complete tree of every synced source
 * (with per-page descriptions, file refs and ids) makes each page carry all
 * 1,800+ entries (~1 MB per page). Root folders stay in the tree as
 * lightweight sidebar tabs (name / description / index link), while only the
 * active source keeps its children.
 */
function slimItem(item: PageTree.Item): PageTree.Item {
  return {
    type: 'page',
    name: item.name,
    url: item.url,
    ...(item.external ? { external: true } : {}),
  };
}

function slimNode(node: PageTree.Node): PageTree.Node {
  if (node.type === 'page') return slimItem(node);
  if (node.type === 'separator') return { type: 'separator', name: node.name };
  return {
    type: 'folder',
    name: node.name,
    ...(node.description ? { description: node.description } : {}),
    ...(node.defaultOpen !== undefined ? { defaultOpen: node.defaultOpen } : {}),
    ...(node.index ? { index: slimItem(node.index) } : {}),
    children: node.children.map(slimNode),
  };
}

export function selectSourceTree(tree: PageTree.Root, sourceId: string | undefined): PageTree.Root {
  const rootFolders = tree.children.filter(
    (node): node is PageTree.Folder => node.type === 'folder' && Boolean(node.root),
  );
  const activeId =
    sourceId ??
    rootFolders[0]?.$ref?.folder ??
    rootFolders[0]?.index?.url.replace(/^\/docs\//u, '').split('/')[0];

  const children = tree.children.map((node) => {
    if (node.type !== 'folder' || !node.root) return slimNode(node);
    const active = node.$ref?.folder === activeId;
    return {
      type: 'folder' as const,
      root: true as const,
      name: node.name,
      ...(node.description ? { description: node.description } : {}),
      ...(node.index ? { index: slimItem(node.index) } : {}),
      children: active ? node.children.map(slimNode) : [],
    };
  });

  return { name: tree.name, children };
}
