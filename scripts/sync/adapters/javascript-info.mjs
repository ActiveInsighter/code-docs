/**
 * Adapter for javascript-tutorial/zh.javascript.info (现代 JavaScript 教程).
 *
 * Upstream layout (after removing the contributor-only files):
 *   1-js/<category>/<article>/article.md      article + task dirs (task.md, solution.md)
 *   2-ui/<category>/<article>/article.md
 *   3-frames-and-windows/<article>/article.md  parts 3-9 have articles directly
 *   ...
 *   9-regular-expressions/<article>/article.md
 *   <part>/<category>/index.md, <part>/index.md  section intros
 *   <article>/<name>.view/…    standalone demo pages referenced by [iframe]/[demo]
 *
 * The adapter converts the tutorial's extended Markdown into MDX this site can
 * render:
 *   - ```js/smart/warn/online/compare/quote fences
 *   - <info:slug>, info:, mdn:, sandbox:, root links
 *   - [iframe]/[demo]/[codetabs]/[html]/[js]/[edit]/[recent]/[old] directives
 *   - raw HTML fragments in prose (safe inline formatting kept, widgets dropped)
 *   - task.md + solution.md embedded into the owning article as <Task>/<Solution>
 *
 * Pages are nested (part / category / article) and accompanied by generated
 * `meta.json` files so the sidebar mirrors the book structure.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  extractHeading,
  splitFrontmatter,
  stripLeadingHeading,
  yamlString,
} from '../lib.mjs';

const PART_SLUGS = {
  '1-js': 'js',
  '2-ui': 'ui',
  '3-frames-and-windows': 'frames-and-windows',
  '4-binary': 'binary',
  '5-network': 'network',
  '6-data-storage': 'data-storage',
  '7-animation': 'animation',
  '8-web-components': 'web-components',
  '9-regular-expressions': 'regular-expressions',
};

const PART_TITLES = {
  '1-js': 'JavaScript 编程语言',
  '2-ui': '浏览器：文档、事件、接口',
  '3-frames-and-windows': '帧与窗口',
  '4-binary': '二进制数据与文件',
  '5-network': '网络请求',
  '6-data-storage': '在浏览器中存储数据',
  '7-animation': '动画',
  '8-web-components': 'Web Components',
  '9-regular-expressions': '正则表达式',
};

const IMAGE_EXT = /\.(svg|png|jpe?g|gif|webp|avif|ico)$/i;
const SAFE_INLINE_TAGS = /<\/?(?:code|sup|sub|b|i|u|em|strong|s|del|br|kbd|input)(?=[\s/>])[^>]*>/gi;
const ASSET_DIR = 'javascript-info';

/* ------------------------------------------------------------------------- */
/* General helpers                                                           */
/* ------------------------------------------------------------------------- */

function naturalCompare(left, right) {
  const order = (value) => {
    const match = /^(\d+)/.exec(value);
    return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
  };
  const diff = order(left) - order(right);
  return diff !== 0 ? diff : left.localeCompare(right, 'en');
}

function stripOrderPrefix(name) {
  return name.replace(/^\d+[-_]?/, '');
}

function slugOf(name) {
  const slug = stripOrderPrefix(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'section';
}

function uniqueSlug(base, used) {
  let slug = base;
  let counter = 2;
  while (used.has(slug)) {
    slug = `${base}-${counter}`;
    counter += 1;
  }
  used.add(slug);
  return slug;
}

function isDir(dir) {
  try {
    return fs.statSync(dir).isDirectory();
  } catch {
    return false;
  }
}

function isFile(file) {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

function readIfExists(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

function parseInfoTokens(info) {
  const tokens = {};
  const pattern = /([a-zA-Z][\w-]*)(?:=("[^"]*"|'[^']*'|[^\s]+))?/g;
  let position = 0;
  let match;
  let first = null;
  while ((match = pattern.exec(info))) {
    // Tokens that directly follow a quoted value inside that value are skipped.
    if (match.index < position) continue;
    let value = match[2];
    if (value?.startsWith('"') || value?.startsWith("'")) {
      value = value.slice(1, -1).replace(/\\(["'])/g, '$1');
    }
    const key = match[1];
    if (first === null) first = key;
    tokens[key] = value ?? true;
    position = pattern.lastIndex;
  }
  return { first, tokens };
}

function parseAttributes(text) {
  const attributes = {};
  const pattern = /([a-zA-Z][\w-]*)(?:=(?:"([^"]*)"|'([^']*)'|([^\s]+)))?/g;
  let match;
  while ((match = pattern.exec(text))) {
    attributes[match[1]] = match[2] ?? match[3] ?? match[4] ?? true;
  }
  return attributes;
}

function htmlAttribute(tag, name) {
  const match = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag);
  return match ? match[1] ?? match[2] : null;
}

function escapeJsxText(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\{/g, '&#123;')
    .replace(/\}/g, '&#125;');
}

function jsxString(value) {
  const escaped = String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\{/g, '&#123;')
    .replace(/\}/g, '&#125;');
  return `"${escaped}"`;
}

function plainText(value) {
  return String(value)
    .replace(/<[^>]+>/g, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[`*_>#]/g, '')
    .replace(/&#96;|&quot;|&amp;/g, (entity) => ({ '&#96;': '`', '&quot;': '"', '&amp;': '&' })[entity] ?? entity)
    .replace(/\s+/g, ' ')
    .trim();
}

function truncate(value, max = 110) {
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1).trimEnd()}…`;
}

/** First readable paragraph of a markdown document, without the leading H1. */
function deriveDescription(markdown) {
  const body = stripLeadingHeading(markdown);
  let fence = null;
  let paragraph = [];
  let inHtml = false;
  const flush = () => {
    const text = plainText(paragraph.join(' '));
    paragraph = [];
    return text.length >= 12 && !text.startsWith('[') ? text : null;
  };
  for (const line of body.split('\n')) {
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
    if (!trimmed) {
      const candidate = flush();
      if (candidate) return truncate(candidate);
      continue;
    }
    if (inHtml) {
      if (trimmed.includes('</table>')) inHtml = false;
      continue;
    }
    if (/^<(table|script|ul|div)\b/i.test(trimmed)) {
      const candidate = flush();
      if (candidate) return truncate(candidate);
      if (/^<table\b/i.test(trimmed) && !trimmed.includes('</table>')) inHtml = true;
      continue;
    }
    if (/^(#{1,6}\s|[-*+]\s|\d+\.\s|\||>|\[[a-z-]+)/.test(trimmed)) {
      const candidate = flush();
      if (candidate) return truncate(candidate);
      continue;
    }
    paragraph.push(trimmed);
  }
  const candidate = flush();
  return candidate ? truncate(candidate) : null;
}

/* ------------------------------------------------------------------------- */
/* Adapter                                                                   */
/* ------------------------------------------------------------------------- */

export function createJavaScriptInfoAdapter() {
  return {
    name: 'javascript-info',

    async generate({ source, repoRoot, commit }) {
      const options = {
        parts: Object.keys(PART_SLUGS),
        ...(source.options ?? {}),
      };
      const upstream = `https://github.com/${source.repo}/blob/${commit}`;
      const assets = new Map(); // output path → absolute source path
      const slugMap = new Map(); // tutorial slug → { route, title }
      const articleRouteByDir = new Map(); // repo directory → site route
      const pages = [];
      const metas = [];
      const articles = [];

      const addAsset = (outputPath, absolutePath) => {
        assets.set(outputPath, absolutePath);
      };

      /* ----- discovery ---------------------------------------------------- */

      const partDirs = options.parts.filter((dir) => isDir(path.join(repoRoot, dir)));
      if (partDirs.length === 0) {
        throw new Error(`[${source.id}] No tutorial part directories found in ${source.repo}.`);
      }

      function PART_TITLES_FALLBACK(name) {
        return name.replace(/^\d+[-_]?/, '').replace(/-/g, ' ');
      }

      function makeArticle(dirAbs, repoRel, folderSlugs, slug) {
        const raw = fs
          .readFileSync(path.join(dirAbs, 'article.md'), 'utf8')
          .replace(/^\uFEFF/, '')
          .replace(/\r\n?/g, '\n');
        const title = extractHeading(raw) ?? path.basename(dirAbs);
        const route = `/docs/${source.id}/${[...folderSlugs, slug].join('/')}`;
        const tutorialSlug = slugOf(path.basename(dirAbs));
        if (!slugMap.has(tutorialSlug)) slugMap.set(tutorialSlug, { route, title });
        articleRouteByDir.set(repoRel, route);
        const taskDirs = fs
          .readdirSync(dirAbs, { withFileTypes: true })
          .filter((entry) => entry.isDirectory() && isFile(path.join(dirAbs, entry.name, 'task.md')))
          .map((entry) => entry.name)
          .sort(naturalCompare);
        const article = { kind: 'article', dirAbs, repoRel, folderSlugs, slug, route, title, raw, taskDirs };
        articles.push(article);
        return article;
      }

      const model = [];
      for (const partDir of partDirs) {
        const partAbs = path.join(repoRoot, partDir);
        const partSlug = PART_SLUGS[partDir] ?? slugOf(partDir);
        const partIndexRaw = readIfExists(path.join(partAbs, 'index.md'));
        const part = {
          kind: 'part',
          dirAbs: partAbs,
          repoRel: partDir,
          slug: partSlug,
          title: partIndexRaw ? extractHeading(partIndexRaw) ?? PART_TITLES[partDir] ?? partDir : PART_TITLES[partDir] ?? partDir,
          description: partIndexRaw ? deriveDescription(partIndexRaw) : null,
          indexRaw: partIndexRaw,
          children: [],
        };

        const partUsed = new Set();
        const entries = fs
          .readdirSync(partAbs, { withFileTypes: true })
          .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
          .map((entry) => entry.name)
          .sort(naturalCompare);

        for (const name of entries) {
          const abs = path.join(partAbs, name);
          const rel = `${partDir}/${name}`;
          if (isFile(path.join(abs, 'article.md'))) {
            const slug = uniqueSlug(slugOf(name), partUsed);
            const article = makeArticle(abs, rel, [partSlug], slug);
            part.children.push(article);
            continue;
          }
          const subEntries = fs
            .readdirSync(abs, { withFileTypes: true })
            .filter((entry) => entry.isDirectory() && isFile(path.join(abs, entry.name, 'article.md')))
            .map((entry) => entry.name)
            .sort(naturalCompare);
          if (subEntries.length === 0) continue;
          const categorySlug = uniqueSlug(slugOf(name), partUsed);
          const indexFile = path.join(abs, 'index.md');
          const indexRaw = readIfExists(indexFile);
          const category = {
            kind: 'category',
            dirAbs: abs,
            repoRel: rel,
            slug: categorySlug,
            title: indexRaw ? extractHeading(indexRaw) ?? PART_TITLES_FALLBACK(name) : PART_TITLES_FALLBACK(name),
            description: indexRaw ? deriveDescription(indexRaw) : null,
            indexRaw,
            children: [],
          };
          const categoryUsed = new Set();
          for (const subName of subEntries) {
            const subAbs = path.join(abs, subName);
            const subRel = `${rel}/${subName}`;
            const slug = uniqueSlug(slugOf(subName), categoryUsed);
            category.children.push(makeArticle(subAbs, subRel, [partSlug, categorySlug], slug));
          }
          part.children.push(category);
        }
        model.push(part);
      }

      /* ----- conversion --------------------------------------------------- */

      function articleIdOf(ctx) {
        return ctx.articleId;
      }

      let copySeq = 0;
      function copyTree(fromDir, toDir) {
        copySeq += 1;
        for (const entry of fs.readdirSync(fromDir, { withFileTypes: true })) {
          if (entry.name.startsWith('.')) continue;
          const from = path.join(fromDir, entry.name);
          const to = `${toDir}/${entry.name}`;
          if (entry.isDirectory()) copyTree(from, to);
          else if (entry.isFile() && !/\.mdx?$/i.test(entry.name)) addAsset(to, from);
        }
      }

      /** Copy a file or directory below the article's asset namespace and return its public URL. */
      function assetUrlFrom(ctx, baseDirAbs, relativePath, kind = 'image') {
        const absolute = path.resolve(baseDirAbs, relativePath);
        if (!isFile(absolute) && !isDir(absolute)) return null;
        const prefix = kind === 'demo' ? 'demos' : kind === 'file' ? 'files' : 'images';
        let namespace = path.relative(ctx.articleDirAbs, absolute).replaceAll('\\', '/');
        if (!namespace || namespace.startsWith('..')) namespace = path.basename(absolute);
        const outputPath = `${prefix}/${ASSET_DIR}/${ctx.articleId}/${namespace}`;
        if (isDir(absolute)) copyTree(absolute, outputPath);
        else addAsset(outputPath, absolute);
        return `/${outputPath}`;
      }

      /** Copy the current working directory (non-markdown files only) as a demo folder. */
      function currentDirDemoUrl(ctx) {
        if (!isFile(path.join(ctx.fromDirAbs, 'index.html'))) return null;
        let namespace = path.relative(ctx.articleDirAbs, ctx.fromDirAbs).replaceAll('\\', '/');
        if (!namespace || namespace.startsWith('..')) namespace = path.basename(ctx.fromDirAbs);
        const outputPath = `demos/${ASSET_DIR}/${ctx.articleId}/${namespace}`;
        copyTree(ctx.fromDirAbs, outputPath);
        return `/${outputPath}/index.html`;
      }

      function mdnUrl(target) {
        const base = 'https://developer.mozilla.org/zh-CN/docs';
        if (target.startsWith('/')) return `${base}${target}`;
        if (target.startsWith('js/')) return `${base}/Web/JavaScript/Reference/Global_Objects/${target.slice(3)}`;
        return `${base}/${target}`;
      }

      function infoLink(slug) {
        const clean = slug.replace(/^\/+/, '');
        const [pathPart, hash = ''] = clean.split('#');
        const entry = slugMap.get(pathPart);
        if (entry) return `${entry.route}${hash ? `#${hash}` : ''}`;
        return `https://zh.javascript.info/${pathPart}${hash ? `#${hash}` : ''}`;
      }

      function resolveDestination(destination, ctx) {
        const raw = destination.replace(/^<|>$/g, '');
        if (!raw) return { url: raw, keep: true };
        if (/^(https?:|mailto:|tel:|data:)/i.test(raw)) return { url: raw };
        if (raw.startsWith('#')) return { url: raw };
        // Already-rewritten site URLs must stay untouched on subsequent passes.
        if (/^\/(docs|images|demos|files)\//.test(raw)) return { url: raw, keep: true };
        if (raw.startsWith('info:')) return { url: infoLink(raw.slice(5)) };
        if (raw.startsWith('mdn:')) return { url: mdnUrl(raw.slice(4)) };
        if (raw.startsWith('sandbox:')) return { drop: true };
        if (raw.startsWith('/')) {
          const trimmed = raw.slice(1);
          const [first, ...rest] = trimmed.split(/[?#]/)[0].split('/');
          const entry = slugMap.get(first);
          if (entry && rest.length === 0) {
            const suffix = raw.slice(1 + first.length);
            return { url: `${entry.route}${suffix}` };
          }
          return { url: `https://zh.javascript.info${raw}` };
        }
        if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return { url: raw };
        // Relative path (image, attachment, or unknown page link).
        const split = /^([^?#]*)(.*)$/u.exec(raw);
        const pathname = split?.[1] ?? raw;
        const suffix = split?.[2] ?? '';
        let decoded = pathname;
        try {
          decoded = decodeURIComponent(pathname);
        } catch {
          // keep raw
        }
        const localAbs = path.resolve(ctx.fromDirAbs, decoded);
        // Links to another synced article (…/article.md or its directory) are site routes.
        const repoRel = path.relative(repoRoot, localAbs).replaceAll('\\', '/').replace(/\/+$/u, '');
        const articleDir = repoRel.endsWith('/article.md') ? repoRel.slice(0, -'/article.md'.length) : repoRel;
        const articleRoute = articleRouteByDir.get(articleDir) ?? articleRouteByDir.get(repoRel);
        if (articleRoute) return { url: `${articleRoute}${suffix}` };
        if (isFile(localAbs)) {
          if (IMAGE_EXT.test(decoded)) {
            const url = assetUrlFrom(ctx, ctx.fromDirAbs, decoded, 'image');
            if (url) return { url: `${url}${suffix}` };
          }
          const url = assetUrlFrom(ctx, ctx.fromDirAbs, decoded, 'file');
          if (url) return { url: `${url}${suffix}` };
        }
        const slugEntry = slugMap.get(decoded.replace(/\.html?$/i, '').replace(/\/+$/u, ''));
        if (slugEntry) return { url: `${slugEntry.route}${suffix}` };
        return { url: raw };
      }

      function linkNeedsAngles(url) {
        return /[\s()<>]/.test(url);
      }

      function markdownDestination(url) {
        return linkNeedsAngles(url) ? `<${url}>` : url;
      }

      function convertInline(line, ctx) {
        if (!/[`\]<{\}()]/.test(line)) return line;

        // Protect inline code spans first.
        const codeSpans = [];
        let text = line.replace(/(`+)([\s\S]*?)\1/g, (match) => {
          codeSpans.push(match);
          return `\u0000IC${codeSpans.length - 1}\u0000`;
        });

        // Autolinks and <info:slug> references become plain Markdown links.
        text = text.replace(/<(https?:\/\/[^>\s]+)>/g, (_match, url) => `[${url}](${url})`);
        text = text.replace(/<info:([^>\s]+)>/g, (_match, slug) => {
          const entry = slugMap.get(slug.replace(/^\/+/, ''));
          return entry
            ? `[${entry.title}](${entry.route})`
            : `[相关章节](https://zh.javascript.info/${slug})`;
        });

        // Raw HTML fragments in prose.
        text = text.replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_match, href, label) => {
          const resolved = resolveDestination(href, ctx);
          if (resolved.drop) return label;
          return `[${label}](${markdownDestination(resolved.url)})`;
        });
        text = text.replace(/<img\b([^>]*?)\/?>/gi, (_match, attrs) => {
          const src = htmlAttribute(attrs, 'src');
          const alt = htmlAttribute(attrs, 'alt') ?? '';
          if (!src) return '';
          // remark-image cannot resolve base64 data URLs; keep the small image as a JSX element.
          if (/^data:/i.test(src)) return `<img src=${jsxString(src)} alt=${jsxString(alt)} />`;
          const resolved = resolveDestination(src, ctx);
          return `![${alt}](${markdownDestination(resolved.url)})`;
        });
        text = text.replace(/<br\s*\/?>/gi, '<br />');
        text = text.replace(/<input\b([^>]*?)(?<!\/)>/gi, '<input$1 />');
        // Strip harmless container tags but keep their text.
        text = text.replace(/<\/?(?:span|div|p|font|center|section|small|mark)\b[^>]*>/gi, '');
        text = text.replace(/<\/?(?:ul|ol|li|table|thead|tbody|tr|td|th)\b[^>]*>/gi, ' ');
        // Keep JSX-safe inline formatting tags without attributes.
        text = text.replace(SAFE_INLINE_TAGS, (tag) =>
          tag.replace(/\s(?:class|style|id|colspan|rowspan|data-[\w-]+)=("[^"]*"|'[^']*'|[^\s>]+)/gi, ''),
        );
        // Anything that still looks like an HTML tag would break MDX; show it literally.
        text = text.replace(/<(?!\/?(?:code|sup|sub|b|i|u|em|strong|s|del|br|kbd|input)(?=[\s/>]))/gi, '&lt;');
        // Curly braces in prose are MDX expressions; render them literally.
        text = text.replace(/\{/g, '&#123;').replace(/\}/g, '&#125;');

        // Markdown links and images: rewrite destinations (no HTML escaping after this point).
        // Labels with deeply nested brackets are handled by rewriting only the
        // destination part first (`](mdn:…)` stays intact as a markdown link).
        text = text.replace(/\]\(\s*(mdn:[^)\s]+|info:[^)\s]+)\s*\)/g, (match, dest) => {
          const resolved = resolveDestination(dest, ctx);
          if (resolved.keep || resolved.url === dest) return match;
          return `](${markdownDestination(resolved.url)})`;
        });
        text = text.replace(/!\[((?:[^\]\\]|\\.)*)\]\(\s*(<[^>\n]+>|[^)\s]+)(?:\s+"[^"]*")?\s*\)/g, (match, alt, rawDest) => {
          const dest = rawDest.replace(/^<|>$/g, '');
          const resolved = resolveDestination(dest, ctx);
          if (resolved.drop) return '';
          if (resolved.keep || resolved.url === dest) return match;
          return `![${alt}](${markdownDestination(resolved.url)})`;
        });
        text = text.replace(/(?<!!)\[((?:[^\[\]\\]|\\.|\[(?:[^\[\]\\]|\\.)*\])*)\]\(\s*(<[^>\n]+>|[^)\s]+)(?:\s+"[^"]*")?\s*\)/g, (match, label, rawDest) => {
          const dest = rawDest.replace(/^<|>$/g, '');
          const resolved = resolveDestination(dest, ctx);
          if (resolved.drop) return label;
          if (resolved.keep || resolved.url === dest) return match;
          return `[${label}](${markdownDestination(resolved.url)})`;
        });

        text = text.replace(/\u0000IC(\d+)\u0000/g, (_match, index) => codeSpans[Number(index)]);
        return text;
      }

      function htmlTableToMarkdown(lines) {
        const html = lines.join('\n');
        const rows = [];
        const rowPattern = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
        let rowMatch;
        while ((rowMatch = rowPattern.exec(html))) {
          const cells = [];
          const cellPattern = /<t([hd])\b[^>]*>([\s\S]*?)<\/t\1>/gi;
          let cellMatch;
          while ((cellMatch = cellPattern.exec(rowMatch[1]))) {
            cells.push(
              cellMatch[2]
                .replace(/<br\s*\/?>/gi, ' ')
                .replace(/<\/?(?:code|strong|em|b|i|sup|sub)\b[^>]*>/gi, '')
                .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
                .replace(/\|/g, '\\|')
                .replace(/\s+/g, ' ')
                .trim(),
            );
          }
          if (cells.length > 0) rows.push(cells);
        }
        if (rows.length === 0) return ['', ...lines.filter((line) => !/<\/?(?:table|thead|tbody|tr|td|th)\b/i.test(line)), ''];
        const width = Math.max(...rows.map((row) => row.length));
        const pad = (row) => [...row, ...Array(width - row.length).fill('')];
        const [header, ...rest] = rows.map(pad);
        return [
          '',
          `| ${header.join(' | ')} |`,
          `| ${Array(width).fill('---').join(' | ')} |`,
          ...rest.map((row) => `| ${row.join(' | ')} |`),
          '',
        ];
      }

      function codeFence(code, language) {
        const longest = Math.max(0, ...(code.match(/`+/g) ?? []).map((run) => run.length));
        const fence = '`'.repeat(Math.max(3, longest + 1));
        return [`${fence}${language ?? ''}`, code, fence];
      }

      function resolveView(ctx, src) {
        if (!src || src === true) return null;
        const cleaned = String(src).replace(/\/+$/u, '');
        const candidates = [`${cleaned}.view`, cleaned.replace(/\.view$/u, '')];
        if (cleaned === '.' || cleaned === './') candidates.push('.');
        for (const candidate of candidates) {
          if (!candidate) continue;
          const dirAbs = candidate === '.' ? ctx.fromDirAbs : path.resolve(ctx.fromDirAbs, candidate);
          if (isDir(dirAbs) && isFile(path.join(dirAbs, 'index.html'))) {
            const url = candidate === '.' ? currentDirDemoUrl(ctx) : assetUrlFrom(ctx, ctx.fromDirAbs, candidate, 'demo');
            if (url) return { dirAbs, url: `${url}/index.html` };
          }
        }
        if (/\.html?$/i.test(cleaned)) {
          const fileAbs = path.resolve(ctx.fromDirAbs, cleaned);
          if (isFile(fileAbs)) {
            const url = assetUrlFrom(ctx, ctx.fromDirAbs, cleaned, 'demo');
            if (url) return { dirAbs: path.dirname(fileAbs), url };
          }
        }
        return null;
      }

      function demoIframe(url, height) {
        const safeHeight = Math.min(720, Math.max(80, Number(height) || 220));
        return `<iframe src="${url}" title="交互示例" height={${safeHeight}} loading="lazy" sandbox="allow-scripts allow-forms allow-modals allow-popups allow-same-origin" className="tutorial-demo" />`;
      }

      function renderCodetabs(ctx, attrs) {
        const view = resolveView(ctx, attrs.src);
        if (!view) return [];
        const files = fs
          .readdirSync(view.dirAbs)
          .filter((name) => /\.(html?|m?js|css|json)$/i.test(name) && isFile(path.join(view.dirAbs, name)))
          .sort((a, b) => {
            const rank = (name) => (/\.html?$/i.test(name) ? 0 : /\.css$/i.test(name) ? 1 : 2);
            return rank(a) - rank(b) || a.localeCompare(b);
          })
          .slice(0, 6);
        const blocks = [demoIframe(view.url, attrs.height ?? 260)];
        const readable = files.filter((name) => fs.statSync(path.join(view.dirAbs, name)).size < 80_000);
        if (readable.length > 0) {
          const langOf = (name) => (/\.html?$/i.test(name) ? 'html' : /\.css$/i.test(name) ? 'css' : 'js');
          const items = readable.map((name) => `"${name}"`).join(', ');
          blocks.push(`<Tabs items={[${items}]}>`);
          for (const name of readable) {
            const code = fs.readFileSync(path.join(view.dirAbs, name), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trimEnd();
            blocks.push('<Tab>', '', ...codeFence(code, langOf(name)), '', '</Tab>');
          }
          blocks.push('</Tabs>');
        }
        return ['', ...blocks.flatMap((block) => (block === '' ? [''] : [block])), ''];
      }

      function renderDirective(name, attrText, ctx, rawLine) {
        const attrs = parseAttributes(attrText.trim());
        if (name === 'iframe' || name === 'demo') {
          if (name === 'demo') {
            let view = null;
            if (attrs.src && attrs.src !== true) {
              view = resolveView(ctx, attrs.src);
            } else {
              const local = currentDirDemoUrl(ctx);
              if (local) view = { url: local };
              else if (ctx.fromDirAbs !== ctx.articleDirAbs) view = resolveView({ ...ctx, fromDirAbs: ctx.articleDirAbs }, 'solution');
            }
            return view ? ['', demoIframe(view.url, attrs.height ?? 220), ''] : [];
          }
          const view = resolveView(ctx, attrs.src);
          return view ? ['', demoIframe(view.url, attrs.height ?? 220), ''] : [];
        }
        if (name === 'codetabs') return renderCodetabs(ctx, attrs);
        if (name === 'html' || name === 'js') {
          if (!attrs.src || attrs.src === true) return [];
          const fileAbs = path.resolve(ctx.fromDirAbs, String(attrs.src));
          if (!isFile(fileAbs)) return [];
          const code = fs.readFileSync(fileAbs, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trimEnd();
          return ['', ...codeFence(code, name === 'html' ? 'html' : 'js'), ''];
        }
        // edit / recent / old / cut are tutorial-engine only.
        return [];
      }

      function renderFence(info, bodyLines, ctx) {
        const { first, tokens } = parseInfoTokens(info);
        const kind = (first ?? '').toLowerCase();
        const inner = bodyLines.join('\n');

        if (kind === 'online' || kind === 'offline') return [];

        if (kind === 'smart' || kind === 'warn') {
          const calloutType = kind === 'warn' ? 'warning' : 'info';
          const title = typeof tokens.header === 'string' ? tokens.header : null;
          const titleAttr = title ? ` title=${jsxString(title)}` : '';
          const converted = convertMarkdown(inner, ctx, { nested: true }).trim();
          return [
            '',
            `<Callout type="${calloutType}"${titleAttr}>`,
            '',
            converted,
            '',
            '</Callout>',
            '',
          ];
        }

        if (kind === 'quote') {
          const author = typeof tokens.author === 'string' ? tokens.author : null;
          const quoted = convertMarkdown(inner, ctx, { nested: true })
            .trim()
            .split('\n')
            .map((line) => (line.trim() ? `> ${line}` : '>'))
            .join('\n');
          return ['', quoted, ...(author ? ['>', `> —— ${author}`] : []), ''];
        }

        if (kind === 'compare') {
          const plus = [];
          const minus = [];
          let bucket = null;
          for (const rawLine of inner.split('\n')) {
            if (/^\+\s?/u.test(rawLine)) {
              bucket = plus;
              plus.push(rawLine.replace(/^\+\s?/u, ''));
            } else if (/^-\s?/u.test(rawLine)) {
              bucket = minus;
              minus.push(rawLine.replace(/^-\s?/u, ''));
            } else if (rawLine.trim() && bucket) {
              bucket.push(rawLine.trim());
            }
          }
          const plusTitle = tokens['title-plus'] ?? tokens.plus ?? '优点';
          const minusTitle = tokens['title-minus'] ?? tokens.minus ?? '注意';
          const blocks = [];
          if (plus.length > 0) {
            blocks.push(
              '',
              `<Callout type="success" title=${jsxString(plusTitle)}>`,
              '',
              convertMarkdown(plus.map((item) => `- ${item}`).join('\n'), ctx, { nested: true }).trim(),
              '',
              '</Callout>',
              '',
            );
          }
          if (minus.length > 0) {
            blocks.push(
              '',
              `<Callout type="warning" title=${jsxString(minusTitle)}>`,
              '',
              convertMarkdown(minus.map((item) => `- ${item}`).join('\n'), ctx, { nested: true }).trim(),
              '',
              '</Callout>',
              '',
            );
          }
          return blocks;
        }

        // Ordinary code block.
        const langMap = { plain: 'text', text: 'text', js: 'js', javascript: 'js', html: 'html', css: 'css', http: 'http', json: 'json', php: 'php', bash: 'bash', shell: 'bash' };
        const language = langMap[kind] ?? (kind && /^[a-z0-9+#-]+$/i.test(kind) ? kind : 'text');
        const code = bodyLines
          .filter((line) => !/^\s*(?:\*!\*|\*\/!\*)\s*$/.test(line))
          .join('\n')
          .replace(/\*!\*/g, '')
          .replace(/\*\/!\*/g, '')
          .replace(/\s+$/u, '');
        return ['', ...codeFence(code, language), ''];
      }

      function convertMarkdown(markdown, ctx, { nested = false } = {}) {
        const lines = markdown.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
        const out = [];
        let index = 0;
        while (index < lines.length) {
          const line = lines[index];

          // Fenced blocks nested in list items / definitions: convert the info
          // box or normalize the fence, keeping code fences inside their list.
          const indentedFence = /^([ \t]+)(`{3,}|~{3,})(.*)$/.exec(line);
          if (indentedFence) {
            const indent = indentedFence[1];
            const markerChar = indentedFence[2][0];
            const markerLength = indentedFence[2].length;
            const info = indentedFence[3].trim();
            const body = [];
            index += 1;
            while (index < lines.length) {
              const current = lines[index];
              const close = /^\s*(`{3,}|~{3,})\s*$/.exec(current);
              index += 1;
              if (close && close[1][0] === markerChar && close[1].length >= markerLength) break;
              body.push(current.startsWith(indent) ? current.slice(indent.length) : current.replace(/^\s{1,4}/, ''));
            }
            const rendered = renderFence(info, body, ctx);
            if (rendered.length === 0) continue;
            const isBox = /^(smart|warn|compare|quote)\b/.test(info);
            if (isBox) {
              out.push('', ...rendered.filter((entry, at) => !(entry === '' && at === 0)), '');
            } else {
              for (const entry of rendered.flatMap((item) => item.split('\n'))) {
                out.push(entry.trim() === '' ? '' : `${indent}${entry}`);
              }
            }
            continue;
          }

          // javascript.info definition-list marker: turn into a list item so
          // indented code blocks below it stay attached.
          const definition = /^(\s*):\s+(.*)$/.exec(line);
          if (definition) {
            out.push(`${definition[1]}- ${convertInline(definition[2], ctx)}`);
            index += 1;
            continue;
          }

          const fence = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
          if (fence) {
            const marker = fence[1];
            const info = fence[2].trim();
            const body = [];
            index += 1;
            while (index < lines.length) {
              const close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(lines[index]);
              if (close && close[1][0] === marker[0] && close[1].length >= marker.length) {
                index += 1;
                break;
              }
              body.push(lines[index]);
              index += 1;
            }
            out.push(...renderFence(info, body, ctx));
            continue;
          }

          const trimmed = line.trim();

          // Multi-line widgets emitted by the tutorial engine.
          if (/^<script\b/i.test(trimmed)) {
            while (index < lines.length && !/<\/script>/i.test(lines[index])) index += 1;
            index += 1;
            continue;
          }
          if (/^<table\b/i.test(trimmed)) {
            const block = [line];
            while (index < lines.length && !/<\/table>/i.test(lines[index])) {
              index += 1;
              block.push(lines[index] ?? '');
            }
            index += 1;
            out.push(...htmlTableToMarkdown(block));
            continue;
          }
          if (/^<ul\b[^>]*function-execution-context-list/i.test(trimmed)) {
            const block = [line];
            while (index < lines.length && !/<\/ul>/i.test(lines[index])) {
              index += 1;
              block.push(lines[index] ?? '');
            }
            index += 1;
            const items = [...block.join('\n').matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)];
            if (items.length > 0) {
              out.push('');
              for (const item of items) {
                const content = item[1]
                  .replace(/<\/(?:span|div)>/gi, ' ')
                  .replace(/<(?:span|div)\b[^>]*>/gi, ' ')
                  .replace(/\s+/g, ' ')
                  .trim();
                out.push(`- ${convertInline(content, ctx)}`);
              }
              out.push('');
            }
            continue;
          }
          if (/^<div\b[^>]*>\s*<\/div>\s*$/i.test(trimmed)) {
            index += 1;
            continue;
          }

          const directive = /^\[([a-z-]+)([^\]]*)\]\s*$/.exec(trimmed);
          if (directive) {
            out.push(...renderDirective(directive[1], directive[2], ctx, line));
            index += 1;
            continue;
          }

          if (/^\s*\[cut[^\]]*\]\s*$/i.test(trimmed)) {
            index += 1;
            continue;
          }

          // Avoid an HTML comment breaking MDX.
          if (/^<!--/.test(trimmed)) {
            while (index < lines.length && !/-->/.test(lines[index])) index += 1;
            index += 1;
            continue;
          }

          out.push(convertInline(line, ctx));
          index += 1;
        }
        let result = out.join('\n');
        result = result.replace(/\n{3,}/g, '\n\n').replace(/[ \t]+$/gm, '');
        return nested ? result.trim() : `${result.trim()}\n`;
      }

      /** Strip HTML comments and pseudo frontmatter from task/solution files. */
      function cleanTaskSource(raw) {
        let text = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
        let importance = null;
        const fm = /^importance:\s*(\d+)\s*\n+\s*---\s*\n*/u.exec(text);
        if (fm) {
          importance = Number(fm[1]);
          text = text.slice(fm[0].length);
        }
        text = text.replace(/^---\s*\n+/u, '');
        return { text, importance };
      }

      /* ----- build pages -------------------------------------------------- */

      function pageFor({ slug, title, description, body, upstreamPath }) {
        // Frontmatter is added by scripts/sync-content.mjs from these fields.
        // Keep parser-sensitive punctuation out of the metadata values.
        const safeMeta = (value) =>
          String(value).replace(/\r?\n/g, ' ').replace(/\{/g, '｛').replace(/\}/g, '｝').trim();
        return {
          slug,
          title: safeMeta(title),
          description: safeMeta(description),
          body: `${body.trim()}\n`,
          upstream: `${upstream}${upstreamPath}`,
        };
      }

      function buildArticle(article, part, category) {
        const articleId = [...article.folderSlugs, article.slug].join('/');
        const ctx = {
          folderSlugs: article.folderSlugs,
          slug: article.slug,
          repoRel: article.repoRel,
          fromDirAbs: article.dirAbs,
          articleDirAbs: article.dirAbs,
          articleId,
        };
        const raw = article.raw;
        const title = extractHeading(raw) ?? article.title;
        const bodyMarkdown = stripLeadingHeading(raw);
        // Descriptions double as search snippets; avoid repeating the article's
        // opening paragraph right below the title.
        const description = `${part.title}${category ? ` · ${category.title}` : ''} · ${title}`;
        let body = convertMarkdown(bodyMarkdown, ctx).trim();

        const taskBlocks = [];
        for (const taskDir of article.taskDirs) {
          const taskAbs = path.join(article.dirAbs, taskDir);
          const taskRaw = fs.readFileSync(path.join(taskAbs, 'task.md'), 'utf8');
          const { text: taskText, importance } = cleanTaskSource(taskRaw);
          const taskTitle = extractHeading(taskText) ?? taskDir.replace(/^\d+[-_]?/, '');
          const taskCtx = {
            ...ctx,
            repoRel: `${article.repoRel}/${taskDir}`,
            fromDirAbs: taskAbs,
          };
          const taskBody = convertMarkdown(stripLeadingHeading(taskText), taskCtx).trim();
          const solutionFile = path.join(taskAbs, 'solution.md');
          const solutionRaw = readIfExists(solutionFile);
          let solution = '';
          if (solutionRaw) {
            const cleaned = cleanTaskSource(solutionRaw).text;
            const solutionCtx = {
              ...taskCtx,
              repoRel: `${article.repoRel}/${taskDir}`,
            };
            solution = convertMarkdown(cleaned, solutionCtx).trim();
          }
          const importanceAttr = importance === null ? '' : ` importance={${importance}}`;
          const safeTaskTitle = plainText(taskTitle) || taskDir;
          const parts = ['', `<Task title=${jsxString(safeTaskTitle)}${importanceAttr}>`, '', taskBody, ''];
          if (solution) {
            parts.push('<Solution>', '', solution, '', '</Solution>', '');
          }
          parts.push('</Task>', '');
          taskBlocks.push(...parts);
        }
        if (taskBlocks.length > 0) {
          body = `${body}\n\n## 练习\n${taskBlocks.join('\n').replace(/\n{3,}/g, '\n\n')}`;
        }

        return pageFor({
          slug: [...article.folderSlugs, article.slug].join('/'),
          title,
          description,
          body,
          upstreamPath: `/${article.repoRel}/article.md`,
        });
      }

      function buildFolder(part, folder) {
        const folderSlugs = folder.kind === 'part' ? [part.slug] : [part.slug, folder.slug];
        const folderPath = path.basename(folder.repoRel);
        const pagesInFolder = [];
        const childMetaPages = [];

        // Index page of the part/category.
        if (folder.indexRaw) {
          const title = extractHeading(folder.indexRaw) ?? folder.title;
          const description = `现代 JavaScript 教程 · ${part.title}${folder.kind === 'category' ? ` · ${folder.title}` : ''}`;
          const ctx = {
            folderSlugs: folder.kind === 'part' ? [part.slug] : [part.slug, folder.slug],
            slug: 'index',
            repoRel: folder.repoRel,
            fromDirAbs: folder.dirAbs,
            articleDirAbs: folder.dirAbs,
            articleId: `${[...folderSlugs, 'index'].join('/')}`,
          };
          const body = convertMarkdown(stripLeadingHeading(folder.indexRaw), ctx).trim();
          pages.push(
            pageFor({
              slug: [...folderSlugs, 'index'].join('/'),
              title,
              description,
              body,
              upstreamPath: `/${folder.repoRel}/index.md`,
            }),
          );
          childMetaPages.push('index');
        }

        for (const child of folder.children) {
          if (child.kind === 'article') {
            pages.push(buildArticle(child, part, folder));
            childMetaPages.push(child.slug);
          } else {
            buildFolder(part, child);
            childMetaPages.push(child.slug);
          }
        }

        metas.push({
          path: folderSlugs.join('/'),
          meta: {
            title: folder.title,
            ...(folder.description ? { description: folder.description } : {}),
            pages: childMetaPages,
            defaultOpen: false,
          },
        });
        return pagesInFolder;
      }

      // Process parts in order. Nested categories must register their meta after
      // their parent, which buildFolder already handles (children first).
      const rootPages = [];
      for (const part of model) {
        buildFolder(part, part);
        rootPages.push(part.slug);
      }

      /* ----- source intro page -------------------------------------------- */

      const totalArticles = articles.length;
      const totalTasks = model
        .flatMap((part) => part.children)
        .flatMap((entry) => (entry.kind === 'article' ? [entry] : entry.children))
        .reduce((sum, article) => sum + article.taskDirs.length, 0);

      const introBody = [
        `全站同步自 [${source.repo}](https://github.com/${source.repo}) 的 \`${source.ref}\` 分支：${model.length} 个部分、${totalArticles} 篇文章、${totalTasks} 道练习题。每篇文章都附带可折叠的参考答案，以及一键复制 / 下载 Markdown。`,
        '',
        '## 目录',
        '',
        ...model.flatMap((part, index) => {
          const isCategoryLayer = part.children.some((child) => child.kind === 'category');
          const articleCount = part.children.reduce(
            (sum, child) => sum + (child.kind === 'article' ? 1 : child.children.length),
            0,
          );
          const label = `${index + 1}. ${part.title}`;
          const detail = isCategoryLayer
            ? `共 ${part.children.length} 个分类、${articleCount} 篇文章`
            : `${articleCount} 篇文章`;
          return [`- [${label}](/docs/${source.id}/${part.slug}) — ${detail}`];
        }),
        '',
        '## 阅读提示',
        '',
        '- 每篇文章末尾的「练习」可以展开「查看答案」对照参考解法。',
        '- 带边框的示例可以直接在页面内运行（隔离在沙箱 iframe 中）。',
        '- 页面上方的 **Copy Markdown** 可以复制当前章节，`/docs/…md` 与 `/android/docs/…md` 提供下载与移动端导出。',
        '',
      ].join('\n');

      pages.unshift(
        pageFor({
          slug: 'index',
          title: source.title,
          description: source.description,
          body: introBody,
          upstreamPath: '/README.md',
        }),
      );

      metas.push({
        path: '',
        meta: {
          title: source.title,
          description: source.description,
          root: true,
          pages: ['index', ...rootPages],
          defaultOpen: false,
        },
      });

      return {
        pages: pages.sort((a, b) => (a.slug === 'index' ? -1 : b.slug === 'index' ? 1 : 0)),
        metas,
        assets: [...assets.entries()].map(([outputPath, absolutePath]) => ({ outputPath, absolutePath })),
      };
    },
  };
}

export const _internals = { parseInfoTokens, parseAttributes, deriveDescription, slugOf };
