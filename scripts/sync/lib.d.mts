export declare function escapeRegExp(value: string): string;
export declare function slugify(value: string): string;
export declare function mapProseLines(markdown: string, transformLine: (line: string) => string): string;
export declare function stripHtmlComments(markdown: string): string;
export declare function rewriteMarkdownLinks(
  markdown: string,
  resolvers: {
    resolveLink?: (destination: string) => string;
    resolveImage?: (destination: string) => string;
  },
): string;
export declare function extractHeading(markdown: string): string | null;
export declare function stripLeadingHeading(markdown: string): string;
export declare function splitFrontmatter(content: string): { frontmatter: string; body: string };
export declare function yamlString(value: string): string;
export declare function demoteHeadings(markdown: string, levels?: number): string;
export declare function countCharacters(markdown: string): number;
