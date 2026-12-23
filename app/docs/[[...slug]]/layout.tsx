import { staticTree } from '@/lib/static-tree';
import { source } from '@/lib/source';
import { baseOptions } from '@/lib/layout.shared';
import { selectSourceTree } from '@/lib/docs-tree';
import { StudyDocsLayout } from '@/components/study-docs-layout';
import type { ReactNode } from 'react';

type LayoutParameters = {
  params: Promise<{
    slug?: string[];
  }>;
};

export default async function DocsSlugLayout({ children, params }: LayoutParameters & { children: ReactNode }) {
  const { slug } = await params;
  const tree = staticTree ? undefined : selectSourceTree(source.getPageTree(), slug?.[0]);

  return (
    <StudyDocsLayout tree={tree} sourceId={slug?.[0]} {...baseOptions()}>
      {children}
    </StudyDocsLayout>
  );
}
