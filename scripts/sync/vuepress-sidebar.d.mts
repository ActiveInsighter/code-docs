export function createSidebarContext(globals?: Record<string, unknown>): Record<string, unknown>;
export function getDefaultExport<T = Record<string, unknown>>(context: Record<string, unknown>): T;
export function runSidebarModule(context: Record<string, unknown>, file: string): void;
export function sidebarStubs(extra?: Record<string, unknown>): Record<string, unknown>;
export function resolveSidebarItems(
  items: unknown[],
  options: { base: string; files: Set<string>; siteRoot?: string },
): Array<Record<string, unknown>>;
export function directoryTreeFromFiles(options: {
  repoRoot: string;
  directory: string;
  indexFileNames?: string[];
  titleOf?: (name: string) => string;
  slugOf?: (name: string) => string;
  titleForFile?: (file: string) => string | null;
  slugForFile?: (file: string, name: string) => string;
  excludeFile?: (file: string) => boolean;
}): {
  page?: { file: string; title?: string | null };
  children: Array<Record<string, unknown>>;
};
