export declare const androidMarkdownVersion: number;
export declare function splitFrontmatter(content: string): { frontmatter: string; body: string };
export declare function parseFrontmatterTitle(frontmatter: string): string | null;
export declare function stripMdxRuntimeSyntax(body: string, options?: { android?: boolean }): string;
export declare function createImageUrlResolver(pageUrl: string): (destination: string) => string;
export declare function renderStaticMarkdown(
  content: string,
  options: { title: string; url: string },
): Promise<string>;
export declare function renderAndroidMarkdown(
  content: string,
  options: { title: string; sourcePath?: string },
): string;
