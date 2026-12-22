export interface RepoIndex {
  files: Set<string>;
  dirs: Set<string>;
}

export function listRepo(repoRoot: string): RepoIndex;
export function encodeRepoPath(repoPath: string): string;
export function slugSegment(value: string, fallbackPrefix?: string): string;
export function slugFromFile(repoPath: string, options?: { stripExtension?: boolean }): string;
export function stripOrderPrefix(name: string): string;
export function parseFrontmatter(frontmatter: string): {
  title?: string;
  shortTitle?: string;
  description?: string;
};
export function deriveDescription(markdown: string, fallback?: string): string;

export interface BookPageSpec {
  type?: 'page';
  slug?: string;
  file?: string;
  body?: string;
  title?: string;
  description?: string;
  upstreamPath?: string;
  headingShift?: number;
  stripHeading?: boolean;
}

export interface BookFolderSpec {
  type: 'folder';
  slug: string;
  title: string;
  description?: string;
  page?: BookPageSpec;
  children: BookNode[];
}

export type BookNode = BookPageSpec | BookFolderSpec;

export function createBookBuilder(options: {
  source: { id: string; title: string; description: string; repo: string; [key: string]: unknown };
  repoRoot: string;
  commit: string;
  siteRoot?: string;
  publicDirs?: string[];
  linkAliases?: Array<{ origin: string; extension?: string }>;
}): {
  files: Set<string>;
  dirs: Set<string>;
  upstream: string;
  route(slug: string): string;
  lookupPage(repoPath: string): { slug: string; route: string } | null;
  assetPublicPath(repoPath: string): string;
  build(input: {
    root: BookPageSpec & { title?: string; description?: string };
    tree: BookNode[];
  }): {
    pages: Array<{ slug: string; title: string; description: string; body: string; upstream: string }>;
    metas: Array<{ path: string; meta: Record<string, unknown> }>;
    assets: Array<{ outputPath: string; absolutePath: string }>;
  };
};

export const _internals: {
  convertMarkdown(markdown: string, ctx: Record<string, unknown>, options?: { nested?: boolean }): string;
  [key: string]: unknown;
};
