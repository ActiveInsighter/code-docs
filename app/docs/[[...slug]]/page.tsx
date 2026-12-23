import { shardParams } from "@/lib/static-shards";
import { getMDXComponents } from '@/components/mdx';
import { getContentSourceUrl } from '@/lib/site-config';
import { toCanonicalPagePath, toMarkdownPath } from '@/lib/site-url';
import { source } from '@/lib/source';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { createRelativeLink } from 'fumadocs-ui/mdx';
import {
  DocsBody,
  DocsDescription,
  DocsPage,
  DocsTitle,
  MarkdownCopyButton,
  PageLastUpdate,
  ViewOptionsPopover,
} from 'fumadocs-ui/layouts/spacious/page';

type PageParameters = {
  params: Promise<{
    slug?: string[];
  }>;
};

export const dynamicParams = false;

// https://nextjs.org/docs/app/api-reference/functions/generate-static-params
export function generateStaticParams() {
  return shardParams(source.generateParams(), Number(process.env.STATIC_DOCS_SHARD_COUNT ?? 1),
    Number(process.env.STATIC_DOCS_SHARD_INDEX ?? 0));
}

export default async function Page({ params }: PageParameters) {
  const { slug } = await params;
  const page = source.getPage(slug);
  if (!page) notFound();

  const data = await page.data.load();
  const MDX = data.body;
  const markdownUrl = toMarkdownPath(page.url);
  const upstream = typeof page.data.upstream === 'string' ? page.data.upstream : undefined;
  const lastModified =
    data.lastModified && !Number.isNaN(data.lastModified.getTime()) ? data.lastModified : undefined;

  return (
    <DocsPage toc={data.toc} full={Boolean(page.data.full)}>
      <DocsTitle className="docs-page-title font-medium">{page.data.title}</DocsTitle>
      <DocsDescription className="mb-1 font-normal">{page.data.description}</DocsDescription>
      {lastModified && (
        <PageLastUpdate date={lastModified} className="mb-3 mt-1" />
      )}
      <div id="docs-page-actions" className="flex items-center gap-2 pb-4 pt-2">
        <MarkdownCopyButton markdownUrl={markdownUrl} className="docs-page-action" />
        <ViewOptionsPopover
          markdownUrl={markdownUrl}
          githubUrl={getContentSourceUrl(page.path, upstream)}
          className="docs-page-action"
        />
      </div>
      <DocsBody id="docs-body" className="pb-10 pt-4">
        <MDX
          components={getMDXComponents({
            a: createRelativeLink(source, page),
          })}
        />
      </DocsBody>
    </DocsPage>
  );
}

export async function generateMetadata({ params }: PageParameters): Promise<Metadata> {
  const { slug } = await params;
  const page = source.getPage(slug);
  if (!page) notFound();

  const canonical = toCanonicalPagePath(page.url);

  return {
    title: page.data.title,
    description: page.data.description,
    alternates: {
      canonical,
      types: { 'text/markdown': toMarkdownPath(page.url) },
    },
    openGraph: {
      type: 'article',
      url: canonical,
      title: page.data.title,
      description: page.data.description,
    },
  };
}
