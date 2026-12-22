/**
 * Generic adapter for future open-source tutorial repositories.
 *
 * Registry options (all optional):
 *   intro:     "README.zh.md"        // synced as the source's index page
 *   docsDir:   "docs/zh"             // directory whose markdown files become chapters
 *   include:   "\\.mdx?$"            // file name filter inside docsDir
 *   exclude:   "node_modules|README" // path filter inside docsDir
 *   language:  "zh"                  // informational only
 *
 * Every markdown file under docsDir becomes one flat page under
 * /docs/<source-id>/<slug>. Relative links to other synced files become site
 * routes; referenced images are copied into public/images/<source-id>/; all
 * other relative links point at the pinned upstream commit.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  demoteHeadings,
  extractHeading,
  rewriteMarkdownLinks,
  slugify,
  splitFrontmatter,
  stripHtmlComments,
  stripLeadingHeading,
} from '../lib.mjs';

const EXTERNAL = /^[a-z][a-z0-9+.-]*:|^\/\//i;
const ASSET_EXT = /\.(svg|png|jpe?g|gif|webp|avif|ico|pdf)$/i;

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

function listFiles(repoRoot, relativeDirectory = '') {
  const output = [];
  const absolute = path.join(repoRoot, relativeDirectory);
  if (!fs.existsSync(absolute)) return output;
  for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const relative = relativeDirectory ? `${relativeDirectory}/${entry.name}` : entry.name;
    if (entry.isDirectory()) output.push(...listFiles(repoRoot, relative));
    else if (entry.isFile()) output.push(relative);
  }
  return output;
}

function listDirectories(repoRoot, relativeDirectory = '') {
  const output = new Set();
  const absolute = path.join(repoRoot, relativeDirectory);
  if (!fs.existsSync(absolute)) return output;
  for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const relative = relativeDirectory ? `${relativeDirectory}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      output.add(relative);
      for (const nested of listDirectories(repoRoot, relative)) output.add(nested);
    }
  }
  return output;
}

function describeFromBody(body, fallback) {
  const lines = body.split(/\r?\n/);
  let fence = false;
  for (const line of lines) {
    if (/^ {0,3}(`{3,}|~{3,})/.test(line)) {
      fence = !fence;
      continue;
    }
    const text = line.trim();
    if (fence || !text) continue;
    if (/^(#|>|[-*+]\s|\d+\.\s|\||<|!\[|```)/.test(text)) continue;
    const plain = text
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/[`*_~]/g, '')
      .trim();
    if (plain.length >= 12) {
      return plain.length > 120 ? `${plain.slice(0, 118).trimEnd()}…` : plain;
    }
  }
  return fallback;
}

export function createGenericDocsAdapter() {
  return {
    name: 'generic-docs',

    async generate({ source, repoRoot, commit }) {
      const options = {
        intro: 'README.zh.md',
        docsDir: 'docs',
        include: '\\.mdx?$',
        exclude: '(^|/)README\\.',
        ...(source.options ?? {}),
      };
      const include = new RegExp(options.include, 'u');
      const exclude = new RegExp(options.exclude, 'u');
      const upstream = `https://github.com/${source.repo}`;
      const allFiles = new Set(listFiles(repoRoot));
      const allDirs = listDirectories(repoRoot);
      const assets = new Map();
      const encodeRepoPath = (repoPath) => repoPath.split('/').map(encodeURIComponent).join('/');

      const docsPrefix = options.docsDir.replace(/^\/+|\/+$/g, '');
      const docFiles = [...allFiles]
        .filter((file) => !docsPrefix || file.startsWith(`${docsPrefix}/`))
        .filter((file) => include.test(file) && !exclude.test(file.slice(docsPrefix.length + 1)))
        .sort();

      /** repo path → page slug */
      const pageByRepoPath = new Map();
      const usedSlugs = new Set();
      for (const file of docFiles) {
        const relative = (docsPrefix ? file.slice(docsPrefix.length + 1) : file).replace(/\.mdx?$/iu, '');
        let slug = relative
          .split('/')
          .map((segment) => slugify(segment))
          .join('--');
        while (usedSlugs.has(slug)) slug = `${slug}-2`;
        usedSlugs.add(slug);
        pageByRepoPath.set(file, slug);
      }
      // Alternative relative spellings (without .md, with .mdx, folder README).
      const lookupDoc = (repoPath) => {
        const candidates = [
          repoPath,
          `${repoPath}.md`,
          `${repoPath}.mdx`,
          `${repoPath}/README.md`,
          `${repoPath}/README.mdx`,
          `${repoPath}/index.md`,
        ];
        for (const candidate of candidates) {
          if (pageByRepoPath.has(candidate)) return pageByRepoPath.get(candidate);
        }
        return null;
      };

      const assetPublicPath = (repoPath) => {
        const parts = repoPath.split('/').filter(Boolean);
        const file = parts.pop() ?? 'asset';
        const directory = parts
          .map((segment) => (segment === '..' ? 'up' : slugify(segment)))
          .filter(Boolean)
          .join('/');
        const safeFile = file.replace(/[^A-Za-z0-9._-]+/gu, '-').replace(/^-+|-+$/gu, '') || 'asset';
        return directory ? `${directory}/${safeFile}` : safeFile;
      };

      function makeResolvers(fileRepoPath) {
        const fileDir = path.posix.dirname(fileRepoPath);
        const resolveImage = (destination) => {
          if (!destination || destination.startsWith('/') || EXTERNAL.test(destination)) return destination;
          const { pathname } = splitSuffix(destination);
          const repoPath = path.posix.normalize(path.posix.join(fileDir, safeDecode(pathname)));
          if (repoPath.startsWith('..') || !allFiles.has(repoPath)) return destination;
          const publicPath = assetPublicPath(repoPath);
          assets.set(`images/${source.id}/${publicPath}`, path.join(repoRoot, repoPath));
          return `/images/${source.id}/${publicPath}`;
        };
        const resolveLink = (destination) => {
          if (!destination || destination.startsWith('#') || destination.startsWith('/') || EXTERNAL.test(destination)) {
            return destination;
          }
          const { pathname, suffix } = splitSuffix(destination);
          let repoPath = path.posix.normalize(path.posix.join(fileDir, safeDecode(pathname)));
          repoPath = repoPath.replace(/^\.\//u, '').replace(/\/+$/u, '');
          if (repoPath === '.') repoPath = '';
          if (repoPath.startsWith('..')) return destination;

          const slug = lookupDoc(repoPath);
          if (slug) return `/docs/${source.id}/${slug}${suffix}`;

          if (ASSET_EXT.test(repoPath) && allFiles.has(repoPath)) {
            const publicPath = assetPublicPath(repoPath);
            assets.set(`images/${source.id}/${publicPath}`, path.join(repoRoot, repoPath));
            return `/images/${source.id}/${publicPath}${suffix}`;
          }
          if (allDirs.has(repoPath)) {
            return `${upstream}/tree/${commit}/${encodeRepoPath(repoPath)}${suffix}`;
          }
          return `${upstream}/blob/${commit}/${encodeRepoPath(repoPath)}${suffix}`;
        };
        return { resolveImage, resolveLink };
      }

      const pages = [];
      const buildPage = ({ repoPath, slug, title, description, body }) => {
        const { resolveImage, resolveLink } = makeResolvers(repoPath);
        return {
          slug,
          title,
          description,
          body: rewriteMarkdownLinks(body, { resolveImage, resolveLink }).trim() + '\n',
          upstream: `${upstream}/blob/${commit}/${encodeRepoPath(repoPath)}`,
          sourcePath: repoPath,
        };
      };

      if (options.intro && allFiles.has(options.intro)) {
        const raw = fs.readFileSync(path.join(repoRoot, options.intro), 'utf8');
        const { body } = splitFrontmatter(stripHtmlComments(raw));
        const introBody = stripLeadingHeading(body);
        pages.push(
          buildPage({
            repoPath: options.intro,
            slug: 'index',
            title: `导读：${source.title}`,
            description: source.description,
            body: introBody,
          }),
        );
      }

      for (const file of docFiles) {
        const raw = fs.readFileSync(path.join(repoRoot, file), 'utf8');
        const { body, frontmatter } = splitFrontmatter(stripHtmlComments(raw));
        const heading = extractHeading(body) ?? path.posix.basename(file, path.posix.extname(file));
        const fmTitle = /^title:\s*(.+)$/mu.exec(frontmatter)?.[1]?.trim().replace(/^["']|["']$/g, '');
        const fmDescription = /^description:\s*(.+)$/mu.exec(frontmatter)?.[1]?.trim().replace(/^["']|["']$/g, '');
        const withoutHeading = stripLeadingHeading(body);
        pages.push(
          buildPage({
            repoPath: file,
            slug: pageByRepoPath.get(file),
            title: fmTitle || heading,
            description: fmDescription || describeFromBody(withoutHeading, `《${source.title}》章节`),
            body: demoteHeadings(withoutHeading, 1),
          }),
        );
      }

      if (pages.length === 0) {
        throw new Error(`[${source.id}] generic-docs adapter found no documents under "${options.docsDir}".`);
      }

      return {
        pages,
        assets: [...assets.entries()].map(([outputPath, absolutePath]) => ({ outputPath, absolutePath })),
      };
    },
  };
}
