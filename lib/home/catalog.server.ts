import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type * as PageTree from 'fumadocs-core/page-tree';
import { source } from '@/lib/source';

export interface HomeChapter {
  tag: string;
  title: string;
  url: string;
}

export interface HomeSection {
  name: string;
  href: string;
  pages: number;
}

export interface HomeSource {
  id: string;
  title: string;
  description: string;
  tone: string;
  href: string;
  repo: string;
  chapters: HomeChapter[];
  sections: HomeSection[];
  totals: { pages: number; articles: number; characters: number; minutes: number };
}

export interface HomeData {
  sources: HomeSource[];
  totals: { sources: number; pages: number; characters: number };
}

interface RegistryEntry {
  id: string;
  title: string;
  description: string;
  tone?: string;
  repo: string;
  enabled?: boolean;
}

function countCharacters(markdown: string): number {
  return markdown
    .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/u, '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/[#>*`_\-[\]()!|]/g, '')
    .replace(/\s+/g, '').length;
}

function withTrailingSlash(url: string): string {
  return url.endsWith('/') ? url : `${url}/`;
}

function isIndexPath(pagePath: string | undefined): boolean {
  return !pagePath || /(^|\/)index\.mdx?$/u.test(pagePath);
}

/** All pages of a folder in sidebar order, starting with its index page. */
function collectPages(node: PageTree.Folder): PageTree.Item[] {
  const pages: PageTree.Item[] = [];
  if (node.index) pages.push(node.index);
  for (const child of node.children) {
    if (child.type === 'folder') pages.push(...collectPages(child));
    else if (child.type === 'page' && !child.external) pages.push(child);
  }
  return pages;
}

function firstUrl(node: PageTree.Folder): string | null {
  if (node.index) return node.index.url;
  for (const child of node.children) {
    if (child.type === 'page' && !child.external) return child.url;
    if (child.type === 'folder') {
      const url = firstUrl(child);
      if (url) return url;
    }
  }
  return null;
}

function folderName(node: PageTree.Folder, fallback: string): string {
  return typeof node.name === 'string' && node.name.trim() ? node.name.trim() : fallback;
}

function countWords(pagePath: string | undefined): number {
  if (!pagePath) return 0;
  try {
    return countCharacters(readFileSync(resolve(process.cwd(), 'content/docs', pagePath), 'utf8'));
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
    const pathOf = (item: PageTree.Item) => pageByUrl.get(item.url)?.path;
    const characters = items.reduce((sum, item) => sum + countWords(pathOf(item)), 0);


    const chapters: HomeChapter[] = items.map((item, index) => {
      const page = pageByUrl.get(item.url);
      const rawTitle = page?.data.title ?? (typeof item.name === 'string' ? item.name : item.url);
      const isIndex = folder.index?.url === item.url || isIndexPath(pathOf(item));
      const chapterMatch = /^s(\d{2})[:：]\s*(.+)$/u.exec(rawTitle);
      return {
        tag: isIndex ? '导读' : chapterMatch ? `s${chapterMatch[1]}` : String(index).padStart(2, '0'),
        title: isIndex ? rawTitle.replace(/^导读[：:]\s*/u, '') : chapterMatch ? chapterMatch[2] : rawTitle,
        url: withTrailingSlash(item.url),
      };
    });

    const sections: HomeSection[] = [];
    for (const child of folder.children) {
      if (child.type !== 'folder') continue;
      const href = firstUrl(child);
      if (!href) continue;
      const key = child.$ref?.folder ?? href;
      const childPages = collectPages(child);
      sections.push({
        name: folderName(child, key.split('/').pop() ?? key),
        href: withTrailingSlash(href),
        pages: childPages.filter((item) => !isIndexPath(pathOf(item))).length,
      });
    }

    sources.push({
      id: entry.id,
      title: entry.title,
      description: entry.description,
      tone: entry.tone ?? 'blue',
      repo: entry.repo,
      href: withTrailingSlash(folder.index?.url ?? chapters[0]?.url ?? `/docs/${entry.id}`),
      chapters,
      sections,
      totals: {
        pages: items.length,
        articles: items.filter((item) => !isIndexPath(pathOf(item))).length,
        characters,
        minutes: Math.max(1, Math.round(characters / 450)),
      },
    });
  }

  cached = {
    sources,
    totals: {
      sources: sources.length,
      pages: sources.reduce((sum, item) => sum + item.totals.pages, 0),
      characters: sources.reduce((sum, item) => sum + item.totals.characters, 0),
    },
  };
  return cached;
}
