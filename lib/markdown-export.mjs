import { getSiteOrigin } from './site-origin.mjs';

/** Android reader Markdown format. v2 keeps the v1 container grammar. */
export const androidMarkdownVersion = 2;

export function splitFrontmatter(content) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(content);
  if (!match) return { frontmatter: '', body: content };
  return { frontmatter: match[1], body: content.slice(match[0].length) };
}

export function parseFrontmatterTitle(frontmatter) {
  const match = /^title:\s*(.+)$/m.exec(frontmatter);
  if (!match) return null;
  return match[1].trim().replace(/^["']|["']$/g, '').trim();
}

/** Run `transform` on prose lines only; fenced code blocks pass through untouched. */
function mapProseLines(markdown, transform) {
  const lines = markdown.split(/\r?\n/);
  const output = [];
  let fence = null;
  for (const line of lines) {
    // Indented fences (inside list items) are code too; protect them as well.
    const marker = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      output.push(line);
      if (marker && marker[1][0] === fence.char && marker[1].length >= fence.length && !marker[2].trim()) {
        fence = null;
      }
      continue;
    }
    if (marker) {
      fence = { char: marker[1][0], length: marker[1].length };
      output.push(line);
      continue;
    }
    output.push(transform(line));
  }
  return output.join('\n');
}

const JSX_WRAPPER_LINE = /^\s*<(\/?)([A-Z][\w.]*)(?:\s[^>]*)?\/?>\s*$/;
const JSX_INLINE_WRAPPER = /^(\s*)<([A-Z][\w.]*)(?:\s[^>]*)?>([\s\S]*?)<\/\2>\s*$/;
const IMPORT_EXPORT_LINE = /^\s*(?:import|export)\s/;
const TOC_FLAG = /^( {0,3}#{1,6}[ \t]+.*?)[ \t]+\[!toc\](?=[ \t]*(?:#+[ \t]*)?$)/u;

function decodeHtmlEntities(value) {
  return value
    .replace(/&#96;/g, '`')
    .replace(/&#123;/g, '{')
    .replace(/&#125;/g, '}')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/**
 * Remove MDX-only runtime syntax (imports/exports, JSX wrapper tags and
 * comments) while keeping authored Markdown, fenced code and text nested in
 * components. `options.android` is accepted for API compatibility with the
 * static export scripts.
 */
export function stripMdxRuntimeSyntax(body, options = {}) {
  const withoutComments = mapProseLines(body, (line) => line.replace(/<!--[\s\S]*?-->/g, ''));
  const output = mapProseLines(withoutComments, (line) => {
    if (IMPORT_EXPORT_LINE.test(line)) return '';
    const trimmed = line.trim();
    const task = /^<Task\b[^>]*\btitle="([^"]*)"[^>]*>$/u.exec(trimmed);
    if (task) return `\n### ${decodeHtmlEntities(task[1])}\n`;
    if (trimmed === '<Solution>') return '\n**参考答案**\n';
    const callout = /^<Callout\b[^>]*\btitle="([^"]*)"[^>]*>$/u.exec(trimmed);
    if (callout) return `\n**${decodeHtmlEntities(callout[1])}**\n`;
    // Generated sandbox demos and inline data-URI images are JSX-only; give
    // Markdown readers a link or an image instead.
    const iframe = /^<iframe\b[^>]*\bsrc="([^"]+)"[^>]*\/?>$/u.exec(trimmed);
    if (iframe) {
      const url = iframe[1].startsWith('/') ? `${getSiteOrigin()}${iframe[1]}` : iframe[1];
      return `[交互示例](${url})`;
    }
    const jsxImage = /^<img\b[^>]*\bsrc="([^"]+)"[^>]*\balt="([^"]*)"[^>]*\/?>$/u.exec(trimmed);
    if (jsxImage) return `![${decodeHtmlEntities(jsxImage[2])}](<${jsxImage[1]}>)`;
    if (JSX_WRAPPER_LINE.test(line)) return '';
    const inline = JSX_INLINE_WRAPPER.exec(line);
    if (inline) return `${inline[1]}${inline[3]}`;
    return line.replace(TOC_FLAG, '$1');
  });

  return output
    .split('\n')
    .filter((line, index, lines) => line.trim() !== '' || (index > 0 && lines[index - 1].trim() !== ''))
    .join('\n');
}

function resolveAndroidDocLink(link, sourcePath) {
  if (!/^\.{1,2}\//u.test(link)) return link;
  const [, pathname, suffix] = /^([^?#]+)(.*)$/u.exec(link);
  let decodedPath;
  try {
    decodedPath = decodeURI(pathname);
  } catch {
    return link;
  }
  const sourceDirectory = pathDirectory(sourcePath ?? '');
  const resolved = resolvePosixPath('/docs', sourceDirectory, decodedPath);
  if (resolved === '/docs') return `/docs${suffix}`;
  if (!resolved.startsWith('/docs/')) return link;
  const slug = resolved
    .slice('/docs/'.length)
    .replace(/\.(md|mdx)$/iu, '')
    .replace(/(^|\/)index$/iu, '');
  const encoded = slug
    .split('/')
    .filter(Boolean)
    .map(encodeURIComponent)
    .join('/');
  return `/docs${encoded ? `/${encoded}` : ''}${suffix}`;
}

function pathDirectory(sourcePath) {
  const normalized = sourcePath.replace(/^\/+/u, '');
  const index = normalized.lastIndexOf('/');
  return index === -1 ? '' : normalized.slice(0, index);
}

function resolvePosixPath(base, ...segments) {
  const parts = base.split('/').filter(Boolean);
  for (const segment of segments.join('/').split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') parts.pop();
    else parts.push(segment);
  }
  return `/${parts.join('/')}`;
}

/** Absolute URL helper for images referenced from a documentation page. */
export function createImageUrlResolver(pageUrl) {
  const origin = getSiteOrigin();
  const base = new URL(pageUrl.endsWith('/') ? pageUrl : `${pageUrl}/`, `${origin}/`);
  return (destination) => {
    if (!destination || /^[a-z][a-z\d+.-]*:/iu.test(destination) || destination.startsWith('//')) return destination;
    try {
      return new URL(destination, base).href;
    } catch {
      return destination;
    }
  };
}

/**
 * Standalone Markdown for `/docs/**.md` downloads and the LLM routes:
 * `# Title (page url)` followed by the body with absolute image URLs.
 */
export async function renderStaticMarkdown(content, { title, url }) {
  const { body } = splitFrontmatter(content);
  const resolveImage = createImageUrlResolver(url);
  const withImages = mapProseLines(stripMdxRuntimeSyntax(body), (line) =>
    line.replace(
      /!\[((?:[^[\]\\]|\\.)*)\]\(\s*([^)\s]+)((?:\s+"[^"]*")?)\s*\)/g,
      (match, alt, destination, titlePart) => {
        const next = resolveImage(destination.replace(/^<|>$/g, ''));
        return next === destination ? match : `![${alt}](<${next}>${titlePart ?? ''})`;
      },
    ),
  );
  const cleaned = withImages;

  // Drop a leading H1 that merely repeats the frontmatter title.
  const lines = cleaned.trimStart().split('\n');
  if (lines[0] && /^#\s+/.test(lines[0])) {
    const heading = lines[0].replace(/^#\s+/, '').replace(/\s+#+\s*$/, '').trim();
    if (heading === title.trim()) {
      lines.shift();
      while (lines.length > 0 && !lines[0].trim()) lines.shift();
    }
  }
  const rest = lines.join('\n').trim();

  return `# ${title} (${url})${rest ? `\n\n${rest}` : ''}\n`;
}

/**
 * Android reader Markdown: a single leading `# Title`, ordinary Markdown and
 * standalone `:::type title` containers (for future MDX-backed sources).
 * Relative article links resolve to `/docs/…` so the reader can map them to
 * `/android/docs/….md` through `/doc-sources.json`.
 */
export function renderAndroidMarkdown(content, { title, sourcePath }) {
  const { body } = splitFrontmatter(content);
  const cleaned = stripMdxRuntimeSyntax(body, { android: true });

  const withLinks = mapProseLines(cleaned, (line) =>
    line.replace(
      /(!?)\[((?:[^[\]\\]|\\.|\[[^[\]]*\])*)\]\(\s*(<[^>\n]+>|[^)\s]+)((?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?)\s*\)/g,
      (match, bang, text, rawTarget, titlePart = '') => {
        if (bang) return match;
        const wrapped = rawTarget.startsWith('<') && rawTarget.endsWith('>');
        const target = wrapped ? rawTarget.slice(1, -1) : rawTarget;
        const next = resolveAndroidDocLink(target, sourcePath);
        if (next === target) return match;
        const formatted = /[\s()<>]/.test(next) ? `<${next}>` : next;
        return `[${text}](${formatted}${titlePart ?? ''})`;
      },
    ),
  ).trim();

  if (/^#\s/u.test(withLinks)) return `${withLinks}\n`;
  return `# ${title}${withLinks ? `\n\n${withLinks}` : ''}\n`;
}
