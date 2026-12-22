export interface SyncSource {
  id: string;
  title: string;
  description: string;
  tone?: string;
  repo: string;
  ref: string;
  adapter: string;
  language?: string;
  enabled?: boolean;
  options?: Record<string, unknown>;
}

export interface GeneratedPage {
  slug: string;
  title: string;
  description: string;
  body: string;
  upstream?: string;
  group?: string | null;
  sourcePath: string;
}

export interface GeneratedAsset {
  outputPath: string;
  absolutePath: string;
}

export interface GeneratedMeta {
  path: string;
  meta: Record<string, unknown>;
}

export interface AdapterResult {
  pages: GeneratedPage[];
  assets: GeneratedAsset[];
  metas?: GeneratedMeta[];
}

export interface SyncAdapter {
  name: string;
  generate(context: { source: SyncSource; repoRoot: string; commit: string }): Promise<AdapterResult>;
}

export declare function parseChapterHeading(heading: string): {
  title: string;
  description: string | null;
};
export declare function createLearnClaudeCodeAdapter(): SyncAdapter;
export declare const _internals: { mapProseLines: typeof import('../lib.mjs').mapProseLines };
