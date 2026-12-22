/**
 * Shared "Markdown book" helpers for the tutorial adapters.
 *
 * Most upstream tutorials are plain Markdown books (with some VuePress / GitBook
 * flavoured syntax). `createBookBuilder` turns a declarative page tree into
 * Fumadocs pages plus nested `meta.json` files, while `convertMarkdown` makes
 * the upstream Markdown safe for MDX:
 *
 *   - fenced code blocks keep their language (normalised to Shiki names)
 *   - HTML comments / `<script>` / `<style>` blocks are removed
 *   - `<img>` and `<a>` become Markdown images / links
 *   - HTML tables become Markdown tables
 *   - VuePress `::: tip` / `::: warning` / `::: details` / `::: code-tabs`
 *     containers become Callout / details / Tabs components
 *   - raw `<` and `{` `}` in prose are escaped; inline code and math are kept
 *   - relative links to synced pages become site routes, referenced images and
 *     attachments are copied under `public/images/<id>` / `public/files/<id>`,
 *     everything else points at the pinned upstream commit on GitHub
 *
 * No third-party dependencies so the sync step stays runnable on a bare Node 22.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { mapProseLines, rewriteMarkdownLinks, splitFrontmatter } from './lib.mjs';

const EXTERNAL = /^[a-z][a-z0-9+.-]*:|^\/\//i;
const IMAGE_EXT = /\.(svg|png|jpe?g|gif|webp|avif|ico|bmp)$/i;
const MAX_ATTACHMENT_BYTES = 12 * 1024 * 1024;
const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/u;

/* ------------------------------------------------------------------------- */
/* Repo + slug helpers                                                       */
/* ------------------------------------------------------------------------- */

export function listRepo(repoRoot) {
  const files = new Set();
  const dirs = new Set();
  const walk = (relativeDirectory) => {
    const absolute = path.join(repoRoot, relativeDirectory);
    let entries;
    try {
      entries = fs.readdirSync(absolute, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name === '.git' || entry.name === 'node_modules') continue;
      const relative = relativeDirectory ? `${relativeDirectory}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        dirs.add(relative);
        walk(relative);
      } else if (entry.isFile()) {
        files.add(relative);
      }
    }
  };
  walk('');
  return { files, dirs };
}

export function encodeRepoPath(repoPath) {
  return String(repoPath)
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function shortHash(value, length = 6) {
  return createHash('sha1').update(String(value)).digest('hex').slice(0, length);
}

/** ASCII-only slug segment; non-ASCII names get a deterministic hash suffix. */
export function slugSegment(value, fallbackPrefix = 'page') {
  const raw = String(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const slug = raw
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (slug) return slug;
  return `${fallbackPrefix}-${shortHash(value)}`;
}

/** Slug for a Markdown file path: ASCII base name, hashed when it is CJK-only. */
export function slugFromFile(repoPath, { stripExtension = true } = {}) {
  let base = path.posix.basename(repoPath);
  if (stripExtension) base = base.replace(/\.mdx?$/iu, '');
  return slugSegment(base, 'doc');
}

export function stripOrderPrefix(name) {
  return String(name).replace(/^\d+[-_.、\s]*/u, '');
}

/** Extract the handful of frontmatter fields the adapters care about. */
export function parseFrontmatter(frontmatter) {
  const fields = {};
  for (const key of ['title', 'shortTitle', 'description']) {
    const match = new RegExp(`^${key}:[ \\t]*(.*)$`, 'mu').exec(frontmatter);
    if (!match) continue;
    let value = match[1].trim();
    if (/^[>|][+-]?$/u.test(value)) continue; // folded/literal blocks are rare here
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    fields[key] = value;
  }
  return fields;
}

/** First readable paragraph, used as page description when upstream has none. */
export function deriveDescription(markdown, fallback = '') {
  let fence = null;
  let inMath = false;
  let paragraph = [];
  const plain = (text) =>
    text
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/<[^>]+>/g, '')
      .replace(/[`*_~>#]/g, '')
      .replace(/&[a-z]+;/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const flush = () => {
    const text = plain(paragraph.join(' '));
    paragraph = [];
    return text.length >= 12 && !/^[|[\]{}()]/.test(text) ? text : null;
  };
  for (const line of markdown.split('\n')) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !line.trim().slice(marker[1].length).trim()) {
        fence = null;
      }
      continue;
    }
    if (marker) {
      const candidate = flush();
      if (candidate) return truncate(candidate);
      fence = marker[1];
      continue;
    }
    const trimmed = line.trim();
    if (/^\$\$/u.test(trimmed)) {
      inMath = !inMath;
      continue;
    }
    if (inMath) continue;
    if (!trimmed) {
      const candidate = flush();
      if (candidate) return truncate(candidate);
      continue;
    }
    if (/^(#{1,6}\s|[-*+]\s|\d+\.\s|\||>|:::|<|!\[|\[!|[A-Za-z_][\w.-]*\s*=\s)/.test(trimmed)) {
      const candidate = flush();
      if (candidate) return truncate(candidate);
      continue;
    }
    paragraph.push(trimmed);
  }
  const candidate = flush();
  return candidate ? truncate(candidate) : fallback;
}

function truncate(value, max = 120) {
  const text = value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;
  return text;
}

function safeMeta(value) {
  return String(value)
    .replace(/\r?\n/g, ' ')
    .replace(/\{/g, '｛')
    .replace(/\}/g, '｝')
    .trim();
}

/* ------------------------------------------------------------------------- */
/* Markdown → MDX conversion                                                 */
/* ------------------------------------------------------------------------- */

const SAFE_INLINE_TAGS = 'code|sup|sub|b|i|u|em|strong|s|del|br|kbd|details|summary|hr';
const SAFE_INLINE_RE = new RegExp(`^/?(?:${SAFE_INLINE_TAGS})(?=[\\s/>])`, 'i');

const LANGUAGE_MAP = {
  plain: 'text',
  plaintext: 'text',
  txt: 'text',
  text: 'text',
  sh: 'bash',
  shell: 'bash',
  console: 'bash',
  javascript: 'js',
  typescript: 'ts',
  jsx: 'jsx',
  tsx: 'tsx',
  'c++': 'cpp',
  cplusplus: 'cpp',
  'c#': 'csharp',
  cs: 'csharp',
  mysql: 'sql',
  hive: 'sql',
  yml: 'yaml',
  md: 'markdown',
  docker: 'dockerfile',
  nginx: 'text',
  powershell: 'powershell',
  bat: 'batch',
  vue: 'vue',
  html: 'html',
  xml: 'xml',
  json: 'json',
  jsonc: 'jsonc',
  java: 'java',
  kotlin: 'kotlin',
  python: 'python',
  py: 'python',
  go: 'go',
  rust: 'rust',
  c: 'c',
  cpp: 'cpp',
  sql: 'sql',
  bash: 'bash',
  css: 'css',
  scss: 'scss',
  yaml: 'yaml',
  ini: 'ini',
  toml: 'toml',
  dockerfile: 'dockerfile',
  makefile: 'makefile',
  http: 'http',
  markdown: 'markdown',
  diff: 'diff',
  graphql: 'graphql',
  protobuf: 'protobuf',
  php: 'php',
  ruby: 'ruby',
  swift: 'swift',
  lua: 'lua',
  perl: 'perl',
  r: 'r',
  latex: 'latex',
  tex: 'latex',
  batch: 'batch',
};

function normalizeLanguage(info) {
  const first = String(info ?? '').trim().split(/\s+/u)[0] ?? '';
  if (!first) return '';
  const cleaned = first.replace(/^\{\.?|\}$/g, '').toLowerCase();
  if (!/^[a-z0-9+#._-]+$/u.test(cleaned)) return 'text';
  return LANGUAGE_MAP[cleaned] ?? 'text';
}

function splitSuffix(destination) {
  const match = /^([^?#]*)(.*)$/u.exec(destination);
  return { pathname: match?.[1] ?? destination, suffix: match?.[2] ?? '' };
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function jsxString(value) {
  return `"${String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\{/g, '&#123;')
    .replace(/\}/g, '&#125;')}"`;
}

function markdownDestination(url) {
  return /[\s()<>]/.test(url) ? `<${url}>` : url;
}

function parseHtmlAttributes(text) {
  const attributes = {};
  const pattern = /([a-zA-Z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let match;
  while ((match = pattern.exec(text))) {
    attributes[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? true;
  }
  return attributes;
}

function escapeJsxAttribute(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function codeFence(code, language) {
  const longest = Math.max(0, ...(code.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return [`${fence}${language ?? ''}`, code, fence];
}

function htmlTableToMarkdown(lines) {
  const html = lines.join('\n');
  const captionMatch = /<caption\b[^>]*>([\s\S]*?)<\/caption>/i.exec(html);
  const rows = [];
  const rowPattern = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let rowMatch;
  while ((rowMatch = rowPattern.exec(html))) {
    const cells = [];
    const cellPattern = /<t([hd])\b[^>]*>([\s\S]*?)<\/t\1>/gi;
    let cellMatch;
    while ((cellMatch = cellPattern.exec(rowMatch[1]))) {
      const text = cellMatch[2]
        .replace(/<br\s*\/?>/gi, ' ')
        .replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)')
        .replace(/<[^>]+>/g, '')
        .replace(/\s+/g, ' ')
        .replace(/\|/g, '\\|')
        .trim();
      cells.push(text);
    }
    if (cells.length > 0) rows.push(cells);
  }
  const caption = captionMatch ? `**${captionMatch[1].replace(/<[^>]+>/g, '').trim()}**` : null;
  if (rows.length === 0) return ['', ...lines.filter((line) => !/<\/?(?:table|thead|tbody|tr|td|th|caption)\b/i.test(line)), ''];
  const width = Math.max(...rows.map((row) => row.length));
  const pad = (row) => [...row, ...Array(width - row.length).fill('')];
  const [header, ...rest] = rows.map(pad);
  const output = ['', ...(caption ? [caption, ''] : [])];
  output.push(`| ${header.join(' | ')} |`);
  output.push(`| ${Array(width).fill('---').join(' | ')} |`);
  for (const row of rest) output.push(`| ${row.join(' | ')} |`);
  output.push('');
  return output;
}

/** Strip HTML comments outside code fences / math. */
function stripHtmlCommentsInLines(lines) {
  const output = [];
  let inComment = false;
  let fence = null;
  for (const line of lines) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/u.exec(line);
    if (fence) {
      output.push(line);
      if (marker && marker[1][0] === fence.char && marker[1].length >= fence.length && !marker[2].trim()) fence = null;
      continue;
    }
    if (marker && !inComment) {
      fence = { char: marker[1][0], length: marker[1].length };
      output.push(line);
      continue;
    }
    let text = line;
    if (inComment) {
      const end = text.indexOf('-->');
      if (end === -1) continue;
      text = text.slice(end + 3);
      inComment = false;
    }
    while (text.includes('<!--')) {
      const start = text.indexOf('<!--');
      const end = text.indexOf('-->', start + 4);
      if (end === -1) {
        text = text.slice(0, start);
        inComment = true;
        break;
      }
      text = `${text.slice(0, start)}${text.slice(end + 3)}`;
    }
    output.push(text);
  }
  return output;
}

function collectContainer(lines, start) {
  const opener = /^\s*:::\s*([A-Za-z-]+)(?:[#.][^\s]*)?(?:\s+(.*?))?\s*$/u.exec(lines[start]);
  let depth = 1;
  let index = start + 1;
  const inner = [];
  while (index < lines.length) {
    const line = lines[index];
    if (/^\s*:::\s*[A-Za-z-]+/u.test(line)) {
      depth += 1;
      inner.push(line);
    } else if (/^\s*:::\s*$/u.test(line)) {
      depth -= 1;
      if (depth === 0) break;
      inner.push(line);
    } else {
      inner.push(line);
    }
    index += 1;
  }
  return { kind: opener[1].toLowerCase(), title: (opener[2] ?? '').trim(), inner, next: index + 1 };
}

function renderCodeTabs(inner, ctx, convert) {
  const tabs = [];
  let current = null;
  for (const line of inner) {
    const marker = /^\s*@tab\s+(.*?)\s*$/u.exec(line);
    if (marker) {
      current = { title: marker[1], lines: [] };
      tabs.push(current);
    } else if (current) {
      current.lines.push(line);
    }
  }
  if (tabs.length === 0) return ['', ...convert(inner.join('\n'), ctx, { nested: true }).split('\n'), ''];
  const items = tabs.map((tab) => jsxString(tab.title)).join(', ');
  const output = ['', `<Tabs items={[${items}]}>`, ''];
  for (const tab of tabs) {
    output.push('<Tab>', '', convert(tab.lines.join('\n'), ctx, { nested: true }).trim(), '', '</Tab>', '');
  }
  output.push('</Tabs>', '');
  return output;
}

function escapeMdxText(text) {
  // Protect autolinks and Markdown destinations so braces inside URLs survive.
  const protectedParts = [];
  const shield = (value) => {
    protectedParts.push(value);
    return `\u0000P${protectedParts.length - 1}\u0000`;
  };
  let shielded = text
    .replace(/<((?:https?|mailto):[^>\s]+)>/gi, (match) => shield(match))
    .replace(/\]\((\s*(?:<[^>\n]+>|[^)\s]+)(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*)\)/g, (match, body) => `](${shield(body)})`);
  shielded = shielded
    .replace(/\{/g, '&#123;')
    .replace(/\}/g, '&#125;')
    .replace(/<(?!\/?(?:code|sup|sub|b|i|u|em|strong|s|del|br|kbd|details|summary|hr)(?=[\s/>]))/gi, '&lt;');
  // Placeholders can nest (an autolink inside a Markdown destination); restore until stable.
  for (let pass = 0; pass < 5 && /\u0000P\d+\u0000/.test(shielded); pass += 1) {
    shielded = shielded.replace(/\u0000P(\d+)\u0000/g, (_match, index) => protectedParts[Number(index)]);
  }
  return shielded;
}

const EMOJI_SHORTCODES = {
  white_check_mark: '✅',
  star: '⭐',
  exclamation: '❗',
  question: '❓',
  arrow_right: '➡️',
  warning: '⚠️',
  bulb: '💡',
  memo: '📝',
  fire: '🔥',
  rocket: '🚀',
  tada: '🎉',
  '+1': '👍',
  heart: '❤️',
  gift_heart: '💝',
  point_right: '👉',
  pushpin: '📌',
  x: '❌',
};

function convertInline(line, ctx) {
  if (!line.trim()) return line;

  // 1. Protect inline code and inline math.
  const protectedParts = [];
  const shield = (value) => {
    protectedParts.push(value);
    return `\u0000I${protectedParts.length - 1}\u0000`;
  };
  let text = line
    .replace(/(`+)([\s\S]*?)\1/g, (match) => shield(match))
    .replace(/\$(?![\s$])(?:\\.|[^$\n])*?(?<![\s\\])\$/g, (match) => shield(match));

  // GitHub emoji shortcodes used by some READMEs.
  text = text.replace(/:([a-z0-9_+-]+):/gi, (match, name) => EMOJI_SHORTCODES[name] ?? match);

  // 2. Convert raw HTML fragments to Markdown / JSX-safe inline tags.
  text = text.replace(/<img\b([^>]*?)\/?>/gi, (_match, attributes) => {
    const attrs = parseHtmlAttributes(attributes);
    const src = typeof attrs.src === 'string' ? attrs.src : '';
    if (!src) return '';
    const alt = typeof attrs.alt === 'string' ? attrs.alt : '';
    const resolved = ctx.resolveImage(src);
    if (!resolved) return '';
    return `![${alt.replace(/[[\]]/g, '\\$&')}](${markdownDestination(resolved)})`;
  });
  text = text.replace(/<a\b([^>]*?)>([\s\S]*?)<\/a>/gi, (_match, attributes, label) => {
    const attrs = parseHtmlAttributes(attributes);
    const href = typeof attrs.href === 'string' ? attrs.href : '';
    const inner = label.trim();
    if (!href) return inner;
    const resolved = ctx.resolveLink(href);
    return `[${inner}](${markdownDestination(resolved)})`;
  });
  text = text.replace(/<br\s*\/?>/gi, '<br />');
  text = text.replace(/<hr\b[^>]*\/?>/gi, '<hr />');
  text = text.replace(/<summary\b[^>]*>/gi, '<summary>');

  // Strip container / media tags but keep their inner text.
  text = text.replace(
    /<\/?(?:span|div|p|center|font|section|article|figure|figcaption|small|big|mark|audio|video|source|track|iframe|button|label|form|noscript|svg|path|style|canvas|object|embed|picture|nav|header|footer|main|aside|template|h[1-6]|mznxqrcodebanner|zsmznxqrcodebanner)\b[^>]*>/gi,
    '',
  );
  // Unknown custom elements with a dash are dropped.
  text = text.replace(/<\/?[a-z][a-z0-9]*-[a-z0-9-]*(?:\s[^>]*)?>/gi, '');
  // Keep safe inline formatting tags, without attributes.
  text = text.replace(
    /<\/?(code|sup|sub|b|i|u|em|strong|s|del|br|kbd|details|summary|hr)\b[^>]*>/gi,
    (tag, name) => {
      const closing = tag.startsWith('</');
      const lower = name.toLowerCase();
      if (closing) return `</${lower}>`;
      if (lower === 'br') return '<br />';
      if (lower === 'hr') return '<hr />';
      return `<${lower}>`;
    },
  );

  // 3. Rewrite Markdown links/images/definitions.
  // Tolerate a common upstream typo: `[text]((https://…))`.
  text = text.replace(/\]\(\((https?:\/\/[^()\s]+)\)\)/g, ']($1)');
  // `rewriteMarkdownLinks` protects autolinks `<https://…>` before matching
  // links, which breaks angle-bracket destinations (`![](<https://…>)`).
  // Replace those destinations with opaque tokens for the rewrite pass.
  const angleDestinations = new Map();
  text = text.replace(/(\]\(\s*)<([^>\n]+)>(\s*\))/g, (_match, prefix, destination, suffix) => {
    const token = `\u0000A${angleDestinations.size}\u0000`;
    angleDestinations.set(token, destination);
    return `${prefix}${token}${suffix}`;
  });
  const unwrapAngle = (destination) => angleDestinations.get(destination) ?? destination;
  text = rewriteMarkdownLinks(text, {
    resolveLink: (destination) => ctx.resolveLink(unwrapAngle(destination)),
    resolveImage: (destination) => ctx.resolveImage(unwrapAngle(destination)),
  });
  // Drop images whose local source does not exist upstream.
  text = text.replace(/!\[[^\]]*\]\(\s*\)/g, '');
  // Shield angle-bracket destinations (`![](<https://… (1).png>)`) from the
  // autolink conversion below, then turn remaining CommonMark autolinks into
  // normal links because MDX does not accept `<https://…>`.
  text = text.replace(/(\]\(\s*)(<[^>\n]+>)(\s*\))/g, (_match, prefix, destination, suffix) => `${prefix}${shield(destination)}${suffix}`);
  text = text.replace(/<((?:https?|mailto):[^>\s]+)>/gi, (_match, url) => `[${url}](${url})`);

  // 4. Escape MDX-sensitive characters in the remaining prose.
  text = escapeMdxText(text);

  // 5. Restore inline code / math.
  return text.replace(/\u0000I(\d+)\u0000/g, (_match, index) => protectedParts[Number(index)]);
}

function shiftHeadings(markdown, delta) {
  if (!delta) return markdown;
  return mapProseLines(markdown, (line) => {
    const match = /^(#{1,6})(\s+.*)$/.exec(line);
    if (!match) return line;
    const level = Math.min(6, Math.max(1, match[1].length + delta));
    return `${'#'.repeat(level)}${match[2]}`;
  });
}

function convertMarkdown(markdown, ctx, { nested = false } = {}) {
  const rawLines = String(markdown).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const lines = stripHtmlCommentsInLines(rawLines);
  const out = [];
  let index = 0;
  let inMathBlock = false;

  while (index < lines.length) {
    const line = lines[index];

    // Display math blocks pass through untouched (KaTeX handles the braces).
    const trimmedLine = line.trim();
    if (/^\[TOC\]$/iu.test(trimmedLine)) {
      index += 1;
      continue;
    }
    if (/^\$\$/u.test(trimmedLine)) {
      const sameLineClose = trimmedLine.length > 2 && trimmedLine.slice(2).includes('$$');
      if (!inMathBlock && !sameLineClose) inMathBlock = true;
      else if (inMathBlock) inMathBlock = false;
      out.push(line);
      index += 1;
      continue;
    }
    if (inMathBlock) {
      out.push(line);
      index += 1;
      continue;
    }

    // Blockquotes are converted recursively so quoted code fences, links and
    // MDX-sensitive characters are handled just like top-level content. They
    // may be indented inside list items (`    > …`).
    if (/^\s*>/.test(line)) {
      const indent = /^(\s*)>/.exec(line)[1];
      const block = [];
      while (index < lines.length && /^\s*>/.test(lines[index])) {
        block.push(lines[index].replace(/^\s*>\s?/, ''));
        index += 1;
      }
      const converted = convertMarkdown(block.join('\n'), ctx, { nested: true }).trim();
      out.push(converted.split('\n').map((quotedLine) => (quotedLine.trim() ? `${indent}> ${quotedLine}` : `${indent}>`)).join('\n'));
      continue;
    }

    // Fenced code block (including fences indented inside list items).
    const fence = /^(\s*)(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      const indent = fence[1];
      const marker = fence[2];
      const language = normalizeLanguage(fence[3]);
      const body = [];
      index += 1;
      while (index < lines.length) {
        const current = lines[index];
        const close = /^\s*(`{3,}|~{3,})\s*$/.exec(current);
        if (close && close[1][0] === marker[0] && close[1].length >= marker.length) {
          index += 1;
          break;
        }
        // Tolerate upstream files where a fence opened inside a list item was
        // never closed: an unindented heading / list item / table / quote
        // starts a new Markdown block and ends the code block.
        if (indent && /^(?:#{1,6}\s|(?:[-*+]|\d+\.)\s|>\s?|\|)/.test(current)) break;
        body.push(current);
        index += 1;
      }
      // Drop trailing blank lines inside the fence, then emit a normalised fence.
      while (body.length > 0 && body[body.length - 1].trim() === '') body.pop();
      const fenceMarker = marker[0].repeat(Math.max(3, marker.length));
      if (indent) {
        out.push(`${indent}${fenceMarker}${language}`);
        for (const bodyLine of body) out.push(bodyLine);
        out.push(`${indent}${fenceMarker}`);
      } else {
        out.push(...codeFence(body.join('\n'), language));
      }
      continue;
    }

    // VuePress containers: ::: tip / warning / details / code-tabs / center …
    const container = /^\s*:::\s*([A-Za-z-]+)/u.exec(line);
    if (container) {
      const block = collectContainer(lines, index);
      index = block.next;
      const convertInner = (source, innerCtx, options) => convertMarkdown(source, innerCtx, options);
      if (block.kind === 'code-tabs') {
        out.push(...renderCodeTabs(block.inner, ctx, convertInner));
        continue;
      }
      const converted = convertMarkdown(block.inner.join('\n'), ctx, { nested: true }).trim();
      if (['tip', 'info', 'note', 'important'].includes(block.kind)) {
        const titleAttr = block.title ? ` title=${jsxString(block.title)}` : '';
        out.push('', `<Callout type="info"${titleAttr}>`, '', converted, '', '</Callout>', '');
      } else if (['warning', 'warn'].includes(block.kind)) {
        const titleAttr = block.title ? ` title=${jsxString(block.title)}` : '';
        out.push('', `<Callout type="warning"${titleAttr}>`, '', converted, '', '</Callout>', '');
      } else if (['danger', 'caution', 'error'].includes(block.kind)) {
        const titleAttr = block.title ? ` title=${jsxString(block.title)}` : '';
        out.push('', `<Callout type="error"${titleAttr}>`, '', converted, '', '</Callout>', '');
      } else if (block.kind === 'details') {
        const summary = block.title || '详情';
        out.push('', '<details>', `<summary>${escapeJsxAttribute(summary)}</summary>`, '', converted, '', '</details>', '');
      } else {
        // center / right / left / unknown wrapper: keep inner content.
        out.push('', converted, '');
      }
      continue;
    }

    // HTML tables (e.g. contributor tables in README files).
    if (/^\s*<table\b/iu.test(line)) {
      const block = [line];
      index += 1;
      while (index < lines.length && !/<\/table>/iu.test(block[block.length - 1])) {
        block.push(lines[index]);
        index += 1;
      }
      const tableLines = htmlTableToMarkdown(block);
      out.push(...tableLines.map((tableLine) => (tableLine.trim() ? convertInline(tableLine, ctx) : tableLine)));
      continue;
    }

    // Script / style blocks in prose are dropped.
    if (/^\s*<(script|style)\b/iu.test(line)) {
      const tag = /^\s*<(script|style)\b/iu.exec(line)[1].toLowerCase();
      index += 1;
      while (index < lines.length && !new RegExp(`</${tag}>`, 'iu').test(lines[index - 1])) {
        if (new RegExp(`</${tag}>`, 'iu').test(lines[index])) {
          index += 1;
          break;
        }
        index += 1;
      }
      continue;
    }

    out.push(convertInline(line, ctx));
    index += 1;
  }

  let result = out.join('\n');
  result = result.replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
  return nested ? result : `${result}\n`;
}

/* ------------------------------------------------------------------------- */
/* Book builder                                                              */
/* ------------------------------------------------------------------------- */

function routeForSlug(sourceId, slug) {
  if (slug === 'index') return `/docs/${sourceId}`;
  if (slug.endsWith('/index')) return `/docs/${sourceId}/${slug.slice(0, -'/index'.length)}`;
  return `/docs/${sourceId}/${slug}`;
}

function stripLeadingHeading(markdown) {
  const lines = markdown.split('\n');
  let index = 0;
  while (index < lines.length && !lines[index].trim()) index += 1;
  if (index < lines.length && /^#{1,2}\s+/.test(lines[index])) {
    lines.splice(index, 1);
    while (index < lines.length && !lines[index].trim()) lines.splice(index, 1);
  }
  return lines.join('\n');
}

/**
 * Create a builder bound to one upstream source.
 *
 * Options:
 *   siteRoot:   repo directory that site-absolute links ("/java/…") refer to
 *   publicDirs: repo directories holding static files referenced as "/assets/…"
 *   linkAliases: [{ origin, extension? }] — absolute links on those origins are
 *                mapped back to synced pages when possible
 */
export function createBookBuilder({
  source,
  repoRoot,
  commit,
  siteRoot = '',
  publicDirs = [],
  linkAliases = [],
}) {
  const { files, dirs } = listRepo(repoRoot);
  const upstream = `https://github.com/${source.repo}`;
  const assets = new Map();
  const pageByFile = new Map();
  const pages = [];
  const metas = [];
  const normalizedSiteRoot = siteRoot.replace(/^\/+|\/+$/g, '');
  const normalizedPublicDirs = publicDirs.map((dir) => dir.replace(/^\/+|\/+$/g, '')).filter(Boolean);
  const normalizedAliases = linkAliases.map((alias) => ({
    origin: alias.origin.replace(/\/+$/g, ''),
    extension: alias.extension ?? '.html',
  }));

  const normalizeRepoPath = (value) =>
    path.posix.normalize(String(value).replace(/\\/g, '/')).replace(/^\.\//u, '').replace(/\/+$/u, '');

  let lowerFileIndex = null;
  function findFileLoose(repoPath) {
    if (files.has(repoPath)) return repoPath;
    if (!lowerFileIndex) {
      lowerFileIndex = new Map();
      for (const file of files) lowerFileIndex.set(file.toLowerCase(), file);
    }
    return lowerFileIndex.get(repoPath.toLowerCase()) ?? null;
  }

  function assetPublicPath(repoPath) {
    const parts = repoPath.split('/').filter(Boolean);
    const file = parts.pop() ?? 'asset';
    const extension = path.posix.extname(file);
    const base = slugSegment(path.posix.basename(file, extension), 'asset');
    const directory = parts.map((segment) => slugSegment(segment, 'dir')).join('/');
    return directory ? `${directory}/${base}${extension.toLowerCase()}` : `${base}${extension.toLowerCase()}`;
  }

  function copyAsset(kind, repoPath) {
    const outputPath = `${kind}/${source.id}/${assetPublicPath(repoPath)}`;
    assets.set(outputPath, path.join(repoRoot, repoPath));
    return `/${outputPath}`;
  }

  function lookupPage(repoPath) {
    const clean = normalizeRepoPath(repoPath);
    const candidates = [
      clean,
      `${clean}.md`,
      `${clean}.mdx`,
      clean ? `${clean}/README.md` : 'README.md',
      clean ? `${clean}/readme.md` : 'readme.md',
      clean ? `${clean}/index.md` : 'index.md',
    ];
    for (const candidate of candidates) {
      const entry = pageByFile.get(candidate);
      if (entry) return entry;
    }
    return null;
  }

  function resolvePublicFile(pathname) {
    const clean = normalizeRepoPath(safeDecode(pathname).replace(/^\/+/u, ''));
    if (!clean || clean.startsWith('..')) return null;
    for (const directory of normalizedPublicDirs) {
      const candidate = `${directory}/${clean}`;
      if (files.has(candidate)) return candidate;
    }
    return null;
  }

  function upstreamUrl(repoPath, suffix = '', kind = 'blob') {
    const clean = normalizeRepoPath(repoPath);
    if (!clean) return `${upstream}/tree/${commit}${suffix}`;
    const targetKind = kind === 'tree' || dirs.has(clean) ? 'tree' : 'blob';
    return `${upstream}/${targetKind}/${commit}/${encodeRepoPath(clean)}${suffix}`;
  }

  function resolveLinkDestination(destination, ctx) {
    const raw = String(destination ?? '').trim().replace(/^<|>$/g, '');
    if (!raw || raw.startsWith('#')) return raw;
    if (/^\/(docs|images|files)\//u.test(raw)) return raw;

    // Absolute links back to the original site become internal routes.
    for (const alias of normalizedAliases) {
      if (!raw.startsWith(`${alias.origin}/`)) continue;
      const { pathname, suffix } = splitSuffix(raw.slice(alias.origin.length));
      let clean = safeDecode(pathname).replace(/^\/+/u, '');
      if (alias.extension && clean.endsWith(alias.extension)) clean = clean.slice(0, -alias.extension.length);
      const entry =
        lookupPage(clean) ??
        (normalizedSiteRoot ? lookupPage(`${normalizedSiteRoot}/${clean}`) : null);
      if (entry) return `${entry.route}${suffix}`;
    }

    // Links to the upstream repository itself: map synced pages to site routes
    // and referenced attachments to local copies.
    if (raw.startsWith(`${upstream}/`)) {
      const match = new RegExp(`^${upstream.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/(blob|tree)/[^/]+/(.+)$`, 'u').exec(raw);
      if (match) {
        const rest = match[2];
        const split = /^([^?#]*)(.*)$/u.exec(rest);
        const repoPath = normalizeRepoPath(safeDecode(split[1]));
        const entry = lookupPage(repoPath);
        if (entry) return `${entry.route}${split[2] ?? ''}`;
        if (files.has(repoPath)) {
          if (IMAGE_EXT.test(repoPath)) return `${copyAsset('images', repoPath)}${split[2] ?? ''}`;
          if (!/\.mdx?$/iu.test(repoPath)) {
            let size = 0;
            try {
              size = fs.statSync(path.join(repoRoot, repoPath)).size;
            } catch {
              size = MAX_ATTACHMENT_BYTES + 1;
            }
            if (size <= MAX_ATTACHMENT_BYTES) return `${copyAsset('files', repoPath)}${split[2] ?? ''}`;
          }
        }
        if (dirs.has(repoPath)) return `${upstream}/tree/${commit}/${encodeRepoPath(repoPath)}${split[2] ?? ''}`;
      }
      return raw;
    }

    if (EXTERNAL.test(raw)) return raw;

    const { pathname, suffix } = splitSuffix(raw);

    // Site-absolute paths.
    if (raw.startsWith('/')) {
      const decoded = safeDecode(pathname).replace(/^\/+/u, '');
      const siteCandidate = normalizeRepoPath(normalizedSiteRoot ? `${normalizedSiteRoot}/${decoded}` : decoded);
      const entry = lookupPage(siteCandidate) ?? lookupPage(decoded);
      if (entry) return `${entry.route}${suffix}`;
      const publicFile = resolvePublicFile(pathname);
      if (publicFile) {
        if (IMAGE_EXT.test(publicFile)) return `${copyAsset('images', publicFile)}${suffix}`;
        return `${copyAsset('files', publicFile)}${suffix}`;
      }
      return raw;
    }

    // Relative links resolve against the current Markdown file.
    const baseDir = path.posix.dirname(ctx.repoPath || (normalizedSiteRoot ? `${normalizedSiteRoot}/index.md` : 'index.md'));
    const decodedPath = safeDecode(pathname);
    let repoPath = normalizeRepoPath(path.posix.join(baseDir, decodedPath));
    if (repoPath === '.') repoPath = '';
    if (repoPath.startsWith('..')) return raw;

    const entry = lookupPage(repoPath);
    if (entry) return `${entry.route}${suffix}`;

    const actualPath = findFileLoose(repoPath);
    if (actualPath) {
      if (actualPath !== repoPath) {
        const looseEntry = lookupPage(actualPath);
        if (looseEntry) return `${looseEntry.route}${suffix}`;
      }
      if (IMAGE_EXT.test(actualPath)) return `${copyAsset('images', actualPath)}${suffix}`;
      if (!/\.mdx?$/iu.test(actualPath)) {
        let size = 0;
        try {
          size = fs.statSync(path.join(repoRoot, actualPath)).size;
        } catch {
          size = MAX_ATTACHMENT_BYTES + 1;
        }
        if (size <= MAX_ATTACHMENT_BYTES) return `${copyAsset('files', actualPath)}${suffix}`;
      }
      return upstreamUrl(actualPath, suffix);
    }
    if (dirs.has(repoPath)) return upstreamUrl(repoPath, suffix, 'tree');
    // Tolerate upstream typos such as `[x](23.foo.md)` for `Day21-30/23.foo.md`.
    const baseName = path.posix.basename(repoPath);
    const matches = [...pageByFile.keys()].filter((file) => path.posix.basename(file) === baseName);
    if (matches.length === 1) return `${pageByFile.get(matches[0]).route}${suffix}`;
    // Bare domains such as `[site](example.com)` are meant to be external links.
    if (
      /^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/.*)?$/iu.test(raw) &&
      !/\.(?:mdx?|png|jpe?g|gif|svg|webp|pdf|zip|sql|py|java|html?|css|js|json|txt|ya?ml|xml|sh|csv|xlsx?|pptx?)$/iu.test(pathname)
    ) {
      return `https://${raw}`;
    }
    return raw;
  }

  function resolveImageDestination(destination, ctx) {
    const raw = String(destination ?? '').trim().replace(/^<|>$/g, '');
    if (!raw || raw.startsWith('#')) return raw;
    if (/^\/(images|files|docs)\//u.test(raw)) return raw;
    if (/^data:/iu.test(raw)) return raw;
    if (EXTERNAL.test(raw)) return raw;

    const { pathname, suffix } = splitSuffix(raw);
    if (raw.startsWith('/')) {
      const publicFile = resolvePublicFile(pathname);
      if (publicFile) return `${copyAsset('images', publicFile)}${suffix}`;
      const decoded = safeDecode(pathname).replace(/^\/+/u, '');
      const siteCandidate = normalizeRepoPath(normalizedSiteRoot ? `${normalizedSiteRoot}/${decoded}` : decoded);
      if (files.has(siteCandidate)) return `${copyAsset('images', siteCandidate)}${suffix}`;
      return '';
    }

    const baseDir = path.posix.dirname(ctx.repoPath || (normalizedSiteRoot ? `${normalizedSiteRoot}/index.md` : 'index.md'));
    const repoPath = normalizeRepoPath(path.posix.join(baseDir, safeDecode(pathname)));
    if (repoPath.startsWith('..')) return '';
    const actualPath = findFileLoose(repoPath);
    if (actualPath) return `${copyAsset('images', actualPath)}${suffix}`;
    // Missing local images are dropped instead of leaving broken relative URLs
    // that the MDX image plugin would try to resolve on disk.
    return '';
  }

  function makeContext(repoPath) {
    return {
      repoPath,
      resolveLink: (destination) => resolveLinkDestination(destination, { repoPath }),
      resolveImage: (destination) => resolveImageDestination(destination, { repoPath }),
    };
  }

  function route(slug) {
    return routeForSlug(source.id, slug);
  }

  function registerPage(spec, fullSlug) {
    if (!spec) return null;
    if (!SLUG_PATTERN.test(fullSlug.split('/').pop() ?? '')) {
      throw new Error(`[${source.id}] Invalid page slug: ${fullSlug}`);
    }
    if (spec.file && pageByFile.has(spec.file)) return null;
    const entry = { slug: fullSlug, route: route(fullSlug) };
    if (spec.file) pageByFile.set(spec.file, entry);
    return { ...spec, slug: fullSlug };
  }

  function normalizeTree(nodes, parentSlug) {
    const items = [];
    for (const node of nodes ?? []) {
      if (!node) continue;
      if (node.type === 'page') {
        const slug = node.slug;
        if (!slug || !SLUG_PATTERN.test(slug)) throw new Error(`[${source.id}] Invalid page slug: ${slug}`);
        const fullSlug = parentSlug ? `${parentSlug}/${slug}` : slug;
        const spec = registerPage(node, fullSlug);
        if (!spec) continue;
        items.push({ kind: 'page', key: slug, spec });
      } else if (node.type === 'folder') {
        const slug = node.slug;
        if (!slug || !SLUG_PATTERN.test(slug)) throw new Error(`[${source.id}] Invalid folder slug: ${slug}`);
        const fullSlug = parentSlug ? `${parentSlug}/${slug}` : slug;
        const indexSpec = node.page ? registerPage(node.page, `${fullSlug}/index`) : null;
        const children = normalizeTree(node.children ?? [], fullSlug);
        if (!indexSpec && children.length === 0) continue;
        items.push({
          kind: 'folder',
          key: slug,
          slug: fullSlug,
          title: node.title,
          description: node.description,
          page: indexSpec,
          children,
        });
      } else {
        throw new Error(`[${source.id}] Unknown tree node type: ${node.type}`);
      }
    }
    return items;
  }

  function collectSpecs(items, output) {
    for (const item of items) {
      if (item.kind === 'page') output.push(item.spec);
      else {
        if (item.page) output.push(item.page);
        collectSpecs(item.children, output);
      }
    }
    return output;
  }

  function collectMetas(items, output) {
    for (const item of items) {
      if (item.kind !== 'folder') continue;
      const meta = {
        title: item.title,
        ...(item.description ? { description: item.description } : {}),
        pages: [...(item.page ? ['index'] : []), ...item.children.map((child) => child.key)],
        defaultOpen: false,
      };
      output.push({ path: item.slug, meta });
      collectMetas(item.children, output);
    }
  }

  function build({ root, tree }) {
    const rootIndex = registerPage({ ...root, slug: 'index' }, 'index');
    if (!rootIndex) throw new Error(`[${source.id}] Root index page is required.`);
    const normalizedTree = normalizeTree(tree ?? [], '');

    metas.push({
      path: '',
      meta: {
        title: root.title ?? source.title,
        description: root.description ?? source.description,
        root: true,
        pages: ['index', ...normalizedTree.map((item) => item.key)],
        defaultOpen: false,
      },
    });
    collectMetas(normalizedTree, metas);

    const specs = [rootIndex, ...collectSpecs(normalizedTree, [])];
    for (const spec of specs) {
      const fromFile = spec.body === undefined && spec.file;
      let raw;
      if (fromFile) {
        raw = fs.readFileSync(path.join(repoRoot, spec.file), 'utf8');
        const { frontmatter, body } = splitFrontmatter(raw);
        const fm = parseFrontmatter(frontmatter);
        raw = body;
        spec._fm = fm;
      } else {
        raw = spec.body ?? '';
        spec._fm = {};
      }
      const fm = spec._fm ?? {};
      const sourcePath = spec.file ?? 'README.md';
      const heading = /^#{1,6}\s+(.+?)\s*#*\s*$/mu.exec(raw)?.[1]?.trim() ?? null;
      const title = spec.title ?? fm.title ?? heading ?? path.posix.basename(sourcePath).replace(/\.mdx?$/iu, '');
      const withoutHeading = spec.stripHeading === false ? raw : stripLeadingHeading(raw);
      const description =
        spec.description ??
        fm.description ??
        deriveDescription(withoutHeading, `《${source.title}》章节`);
      const shifted = shiftHeadings(withoutHeading, spec.headingShift ?? 0);
      const ctx = makeContext(sourcePath);
      const body = convertMarkdown(shifted, ctx).trim();
      pages.push({
        slug: spec.slug,
        title: safeMeta(title),
        description: safeMeta(description),
        body: `${body}\n`,
        upstream: `${upstream}/blob/${commit}/${encodeRepoPath(spec.upstreamPath ?? sourcePath)}`,
      });
    }

    return {
      pages,
      metas,
      assets: [...assets.entries()].map(([outputPath, absolutePath]) => ({ outputPath, absolutePath })),
    };
  }

  return {
    files,
    dirs,
    upstream,
    route,
    lookupPage,
    assetPublicPath,
    build,
    // Exposed for adapter-specific pre-processing (e.g. resolving links before conversion).
    resolveLink: (destination, repoPath) => resolveLinkDestination(destination, { repoPath }),
    resolveImage: (destination, repoPath) => resolveImageDestination(destination, { repoPath }),
  };
}

export const _internals = {
  convertMarkdown,
  convertInline,
  normalizeLanguage,
  escapeMdxText,
  htmlTableToMarkdown,
  slugSegment,
  parseFrontmatter,
  deriveDescription,
  listRepo,
};
