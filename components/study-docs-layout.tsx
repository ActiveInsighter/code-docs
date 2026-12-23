'use client';

import { staticTree } from '@/lib/static-tree';
import { selectSourceTree } from '@/lib/docs-tree';

import { DocsLayout, type DocsLayoutProps } from 'fumadocs-ui/layouts/spacious';

// Spacious layout (the one fumadocs.dev uses): `root: true` folders become the
// sidebar tab dropdown.
export function StudyDocsLayout({ tree, sourceId, ...props }: Omit<DocsLayoutProps, 'tree'> & {
  tree?: DocsLayoutProps['tree'];
  sourceId?: string;
}) {
  const navigation = tree ?? (staticTree && selectSourceTree(staticTree, sourceId));
  if (!navigation) throw new Error('Missing documentation sidebar');
  return <DocsLayout {...props} tree={navigation} sidebar={{ defaultOpenLevel: 0 }} />;
}
