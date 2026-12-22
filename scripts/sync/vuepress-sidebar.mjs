/**
 * Read a VuePress / vuepress-theme-hope sidebar configuration without adding
 * any build dependency.
 *
 * Upstream sidebar files are plain data (arrays / objects / helper calls), so
 * stripping their imports and evaluating them in a `vm` context with a few
 * stubs is enough. The resolved tree mirrors the upstream sidebar order and
 * titles, which the JavaGuide / toBeBetterJavaer adapters then turn into
 * Fumadocs folders and pages.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

function stripTypes(source) {
  return source
    .replace(/^import\s+type\s+[\s\S]*?from\s+["'][^"']+["'];?[ \t]*$/gm, '')
    .replace(/^import\s+[\s\S]*?from\s+["'][^"']+["'];?[ \t]*$/gm, '')
    .replace(/^import\s+["'][^"']+["'];?[ \t]*$/gm, '')
    .replace(/^export\s+default\s+/gm, 'exports.default = ')
    .replace(/^export\s+(?=(?:const|let|var|function|class|async)\b)/gm, '')
    .replace(/\s+satisfies\s+[A-Za-z0-9_$.<>\[\]| ]+\s*;?/g, ';')
    .replace(/\s+as\s+const\b/g, '');
}

export function createSidebarContext(globals = {}) {
  const context = {
    exports: {},
    console,
    ...globals,
  };
  vm.createContext(context);
  return context;
}

export function getDefaultExport(context) {
  return vm.runInContext('exports.default', context);
}

/** Evaluate one sidebar module inside an existing context. */
export function runSidebarModule(context, file) {
  const source = fs.readFileSync(file, 'utf8');
  vm.runInContext(stripTypes(source), context, { filename: path.basename(file) });
}

/** Standard vuepress-theme-hope helper stubs for a sidebar context. */
export function sidebarStubs(extra = {}) {
  const ICONS = new Proxy(
    {},
    {
      get: (_target, key) => `icon:${String(key)}`,
    },
  );
  const COMMON_TEXT = {
    IMPORTANT_POINTS: '重要知识点',
    SOURCE_CODE_ANALYSIS: '源码分析',
  };
  return {
    ICONS,
    COMMON_TEXT,
    createImportantSection: (children) => ({ text: COMMON_TEXT.IMPORTANT_POINTS, collapsible: true, children }),
    createSourceCodeSection: (children) => ({ text: COMMON_TEXT.SOURCE_CODE_ANALYSIS, collapsible: true, children }),
    createTimelineSection: (children) => ({ text: '时间线', collapsible: true, children }),
    arraySidebar: (items) => items,
    sidebar: (config) => config,
    navbar: (config) => config,
    ...extra,
  };
}

function joinUrl(base, relative) {
  if (!relative) return base;
  if (relative.startsWith('/')) return relative;
  const parts = (base.endsWith('/') ? base : `${base}/`).split('/').filter(Boolean);
  for (const segment of relative.split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') parts.pop();
    else parts.push(segment);
  }
  return `/${parts.join('/')}`;
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function createFileFinder({ files, siteRoot = '' }) {
  const root = siteRoot.replace(/^\/+|\/+$/g, '');
  return (urlPath) => {
    let clean = safeDecode(urlPath.split('#')[0].split('?')[0]);
    if (/\.html?$/iu.test(clean)) clean = clean.replace(/\.html?$/iu, '');
    clean = clean.replace(/^\/+|\/+$/g, '');
    const withRoot = (value) => (root ? `${root}/${value}` : value);
    const candidates = [];
    if (/\.mdx?$/iu.test(clean)) candidates.push(withRoot(clean));
    candidates.push(
      withRoot(`${clean}.md`),
      withRoot(`${clean}.mdx`),
      withRoot(clean ? `${clean}/README.md` : 'README.md'),
      withRoot(clean ? `${clean}/readme.md` : 'readme.md'),
      withRoot(clean ? `${clean}/index.md` : 'index.md'),
    );
    for (const candidate of candidates) {
      if (files.has(candidate)) return candidate;
    }
    return null;
  };
}

/**
 * Resolve one sidebar array (the value stored under a config key) into
 * `{ kind: 'page' | 'folder' }` nodes carrying repo file paths.
 */
export function resolveSidebarItems(items, { base, files, siteRoot = '' }) {
  const findFile = createFileFinder({ files, siteRoot });

  function walk(list, prefix) {
    const output = [];
    for (const item of list ?? []) {
      if (typeof item === 'string') {
        const url = joinUrl(prefix, item);
        const file = findFile(url);
        if (file) output.push({ kind: 'page', title: null, file, url });
        continue;
      }
      if (!item || typeof item !== 'object') continue;
      const ownPrefix = item.prefix
        ? item.prefix.startsWith('/')
          ? item.prefix
          : joinUrl(prefix, item.prefix)
        : prefix;

      let page = null;
      if (typeof item.link === 'string') {
        if (/^(?:https?:|mailto:|tel:)/iu.test(item.link)) {
          // External sidebar links are not pages on this site.
        } else {
          const url = item.link.startsWith('/') ? item.link : joinUrl(ownPrefix, item.link);
          const file = findFile(url);
          if (file) page = { title: item.text || null, file, url };
        }
      }
      const children = item.children ? walk(item.children, ownPrefix) : [];
      if (page && children.length === 0) {
        output.push({ kind: 'page', title: page.title, file: page.file, url: page.url });
      } else if (page || children.length > 0) {
        output.push({
          kind: 'folder',
          title: item.text || 'Group',
          prefix: ownPrefix,
          page,
          children,
        });
      }
    }
    return output;
  }

  return walk(items, base);
}

/**
 * Build a folder tree from a directory of Markdown files (used for sections
 * that upstream's sidebar links to as plain directories, and for archives).
 * `indexFileNames` are treated as folder index pages.
 */
export function directoryTreeFromFiles({
  repoRoot,
  directory,
  indexFileNames = ['README.md', 'readme.md', 'index.md'],
  titleOf = (name) => name,
  slugOf = (name) => name,
  titleForFile = () => null,
  slugForFile,
  excludeFile = () => false,
}) {
  const prefix = directory.replace(/^\/+|\/+$/g, '');

  function buildLevel(relativeDirectory) {
    const absolute = path.join(repoRoot, relativeDirectory);
    if (!fs.existsSync(absolute)) return { page: undefined, children: [] };
    const entries = fs
      .readdirSync(absolute, { withFileTypes: true })
      .filter((entry) => !entry.name.startsWith('.'))
      .sort((left, right) => left.name.localeCompare(right.name, 'zh-Hans-CN', { numeric: true }));

    const used = new Set();
    const uniqueSlug = (value) => {
      const base = slugOf(value);
      let slug = base;
      let counter = 2;
      while (used.has(slug)) {
        slug = `${base}-${counter}`;
        counter += 1;
      }
      used.add(slug);
      return slug;
    };

    const indexEntry = entries.find((entry) => entry.isFile() && indexFileNames.includes(entry.name));
    let page;
    if (indexEntry) {
      const file = `${relativeDirectory}/${indexEntry.name}`;
      page = { file, title: titleForFile(file) ?? titleOf(indexEntry.name) };
    }

    const nodes = [];
    for (const entry of entries) {
      if (!entry.isFile() || !/\.mdx?$/iu.test(entry.name) || indexFileNames.includes(entry.name)) continue;
      const file = `${relativeDirectory}/${entry.name}`;
      if (excludeFile(file)) continue;
      const baseName = entry.name.replace(/\.mdx?$/iu, '');
      nodes.push({
        type: 'page',
        slug: uniqueSlug(slugForFile ? slugForFile(file, entry.name) : baseName),
        title: titleForFile(file) ?? undefined,
        file,
      });
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const child = buildLevel(`${relativeDirectory}/${entry.name}`);
      if (!child.page && child.children.length === 0) continue;
      nodes.push({
        type: 'folder',
        slug: uniqueSlug(entry.name),
        title: titleOf(entry.name),
        page: child.page,
        children: child.children,
      });
    }
    return { page, children: nodes };
  }

  return buildLevel(prefix);
}
