import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type * as PageTree from 'fumadocs-core/page-tree';
import { source } from '@/lib/source';

function countCharacters(markdown: string): number {
  return markdown.replace(/```[\s\S]*?```/g, '').replace(/[#>*`_\-[\]()!]/g, '').replace(/\s+/g, '').length;
}

export interface HomeChapter {
  tag: string;
  title: string;
  description: string;
  url: string;
}

export interface HomeSource {
  id: string;
  title: string;
  description: string;
  tone: string;
  href: string;
  chapters: HomeChapter[];
  characters: number;
}

export interface HomeData {
  sources: HomeSource[];
  totals: { sources: number; chapters: number; characters: number };
}

interface RegistryEntry {
  id: string;
  title: string;
  description: string;
  tone?: string;
  enabled?: boolean;
}

function withTrailingSlash(url: string): string {
  return url.endsWith('/') ? url : `${url}/`;
}

function collectPages(node: PageTree.Folder): PageTree.Item[] {
  const pages: PageTree.Item[] = [];
  if (node.index) pages.push(node.index);
  for (const child of node.children) {
    if (child.type === 'folder') pages.push(...collectPages(child));
    else if (child.type === 'page' && !child.external) pages.push(child);
  }
  return pages;
}

function countWords(pagePath: string | undefined): number {
  if (!pagePath) return 0;
  try {
    const raw = readFileSync(resolve(process.cwd(), 'content/docs', pagePath), 'utf8');
    return countCharacters(raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/u, ''));
  } catch {
    return 0;
  }
}

let cached: HomeData | undefined;

/** Everything the home page shows, derived from sources.json + the page tree at build time. */
export function getHomeData(): HomeData {
  if (cached) return cached;

  const registry = JSON.parse(
    readFileSync(resolve(process.cwd(), 'sources.json'), 'utf8'),
  ) as { sources: RegistryEntry[] };
  const tree = source.getPageTree();
  const roots = tree.children.filter(
    (node): node is PageTree.Folder => node.type === 'folder' && node.root === true,
  );
  const pageByUrl = new Map(source.getPages().map((page) => [page.url, page] as const));

  const sources: HomeSource[] = [];
  for (const entry of registry.sources.filter((item) => item.enabled !== false)) {
    const folder = roots.find((node) => node.$ref?.folder === entry.id);
    if (!folder) continue;

    const items = collectPages(folder);
    const chapters: HomeChapter[] = items.map((item) => {
      const page = pageByUrl.get(item.url);
      const rawTitle = page?.data.title ?? (typeof item.name === 'string' ? item.name : item.url);
      const isIndex = folder.index?.url === item.url;
      const chapterMatch = /^s(\d{2})[:：]\s*(.+)$/u.exec(rawTitle);
      const tag = isIndex ? '导读' : chapterMatch ? `s${chapterMatch[1]}` : '';
      const title = isIndex
        ? rawTitle.replace(/^导读[：:]\s*/u, '')
        : chapterMatch
          ? chapterMatch[2]
          : rawTitle;
      return {
        tag,
        title,
        description: typeof page?.data.description === 'string' ? page.data.description : '',
        url: withTrailingSlash(item.url),
      };
    });

    sources.push({
      id: entry.id,
      title: entry.title,
      description: entry.description,
      tone: entry.tone ?? 'blue',
      href: withTrailingSlash(folder.index?.url ?? chapters[0]?.url ?? `/docs/${entry.id}`),
      chapters,
      characters: items.reduce((sum, item) => sum + countWords(pageByUrl.get(item.url)?.path), 0),
    });
  }

  cached = {
    sources,
    totals: {
      sources: sources.length,
      chapters: sources.reduce((sum, item) => sum + Math.max(0, item.chapters.length - 1), 0),
      characters: sources.reduce((sum, item) => sum + item.characters, 0),
    },
  };
  return cached;
}
