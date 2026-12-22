/**
 * Adapter for shareAI-lab/learn-claude-code.
 *
 * Upstream layout (Chinese, the recommended main line):
 *   README-zh.md                 intro / vision
 *   s01_agent_loop/README.zh.md  chapter 1
 *   s01_agent_loop/images/*.svg  chapter figures
 *   ...
 *   s17_goal_loop/README.zh.md
 *
 * The adapter maps every `sNN_*` directory to a flat docs page
 * `sNN-name.mdx` and copies referenced images to `public/images/<id>/<slug>/`.
 * Links between chapters become site routes; everything that is not synced
 * (English/Japanese READMEs, code.py, legacy docs) points at the pinned
 * upstream commit on GitHub.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  extractHeading,
  mapProseLines,
  rewriteMarkdownLinks,
  stripHtmlComments,
  stripLeadingHeading,
} from '../lib.mjs';

const EXTERNAL = /^[a-z][a-z0-9+.-]*:|^\/\//i;
const ASSET_EXT = /\.(svg|png|jpe?g|gif|webp|avif|ico)$/i;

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

function encodeRepoPath(repoPath) {
  return repoPath.split('/').map(encodeURIComponent).join('/');
}

/** Split "s08: Context Compact：上下文总会满…" into sidebar title and subtitle. */
export function parseChapterHeading(heading) {
  const match = /^s(\d{2})[:：]\s*(.+)$/u.exec(heading.trim());
  if (!match) return { title: heading.trim(), description: null };
  const number = match[1];
  const rest = match[2].trim();
  const split = /^(.+?)(?:\s+[—–]\s+|\s*[：:]\s*)(.+)$/u.exec(rest);
  if (!split) return { title: `s${number}: ${rest}`, description: null };
  return { title: `s${number}: ${split[1].trim()}`, description: split[2].trim() };
}

function listRepo(repoRoot) {
  const files = new Set();
  const dirs = new Set();
  const walk = (relativeDirectory) => {
    const absolute = path.join(repoRoot, relativeDirectory);
    for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
      if (entry.name === '.git') continue;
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

export function createLearnClaudeCodeAdapter() {
  return {
    name: 'learn-claude-code',

    async generate({ source, repoRoot, commit }) {
      const options = {
        intro: 'README-zh.md',
        chapterDirPattern: '^s\\d{2}_',
        chapterReadme: 'README.zh.md',
        ...(source.options ?? {}),
      };
      const chapterDirPattern = new RegExp(options.chapterDirPattern, 'u');
      const { files, dirs } = listRepo(repoRoot);
      const upstream = `https://github.com/${source.repo}`;

      const chapterDirs = new Map();
      for (const dir of [...dirs].sort()) {
        if (!chapterDirPattern.test(dir)) continue;
        if (!files.has(`${dir}/${options.chapterReadme}`)) continue;
        chapterDirs.set(dir, dir.replace(/_/g, '-'));
      }
      if (chapterDirs.size === 0) {
        throw new Error(
          `[${source.id}] No chapter directories matched ${options.chapterDirPattern} with ${options.chapterReadme}.`,
        );
      }

      const assets = new Map();

      function resolveRepoPath(fileRepoPath, destination) {
        const fileDir = path.posix.dirname(fileRepoPath);
        const { pathname, suffix } = splitSuffix(destination);
        const decoded = safeDecode(pathname);
        let repoPath = path.posix.normalize(path.posix.join(fileDir, decoded));
        repoPath = repoPath.replace(/^\.\//u, '').replace(/\/+$/u, '');
        if (repoPath === '.') repoPath = '';
        return { repoPath, suffix, trailingSlash: decoded.endsWith('/') };
      }

      function upstreamUrl(repoPath, suffix = '') {
        if (dirs.has(repoPath)) return `${upstream}/tree/${commit}/${encodeRepoPath(repoPath)}${suffix}`;
        return `${upstream}/blob/${commit}/${encodeRepoPath(repoPath)}${suffix}`;
      }

      function assetPublicPath(repoPath) {
        const parts = repoPath.split('/');
        let mapped;
        if (parts.length >= 3 && chapterDirs.has(parts[0]) && parts[1] === 'images') {
          mapped = [chapterDirs.get(parts[0]), ...parts.slice(2)];
        } else if (parts[0] === 'images') {
          mapped = ['shared', ...parts.slice(1)];
        } else {
          mapped = [chapterDirs.get(parts[0]) ?? 'shared', ...parts.slice(chapterDirs.has(parts[0]) ? 1 : 0)];
        }
        return mapped.join('/');
      }

      function makeResolvers(fileRepoPath) {
        const resolveImage = (destination) => {
          if (!destination || destination.startsWith('/') || EXTERNAL.test(destination)) return destination;
          const { pathname } = splitSuffix(destination);
          const decoded = safeDecode(pathname);
          const repoPath = path.posix.normalize(path.posix.join(path.posix.dirname(fileRepoPath), decoded));
          if (repoPath.startsWith('..') || !files.has(repoPath)) return destination;
          const publicPath = assetPublicPath(repoPath);
          assets.set(`images/${source.id}/${publicPath}`, path.join(repoRoot, repoPath));
          return `/images/${source.id}/${publicPath}`;
        };

        const resolveLink = (destination) => {
          if (!destination || destination.startsWith('#') || destination.startsWith('/') || EXTERNAL.test(destination)) {
            return destination;
          }
          const { repoPath: pathname, suffix, trailingSlash } = resolveRepoPath(fileRepoPath, destination);
          if (pathname.startsWith('..') || /^\.\.(?:\/|$)/u.test(suffix)) return destination;
          if (!pathname) return destination;

          // Links to a synced chapter directory (with or without trailing slash).
          if (chapterDirs.has(pathname)) {
            return `/docs/${source.id}/${chapterDirs.get(pathname)}${suffix}`;
          }

          const dir = path.posix.dirname(pathname);
          const base = path.posix.basename(pathname);

          // Links to a synced Chinese chapter README (anchors keep working).
          if (chapterDirs.has(dir) && base === options.chapterReadme && !trailingSlash) {
            return `/docs/${source.id}/${chapterDirs.get(dir)}${suffix}`;
          }

          // Intro page.
          if (pathname === '' || pathname === options.intro.replace(/\.md$/u, '') || pathname === options.intro) {
            return `/docs/${source.id}${suffix}`;
          }

          // Everything else lives upstream: code.py, legacy docs/, English/Japanese READMEs.
          if (ASSET_EXT.test(pathname) && files.has(pathname)) {
            const publicPath = assetPublicPath(pathname);
            assets.set(`images/${source.id}/${publicPath}`, path.join(repoRoot, pathname));
            return `/images/${source.id}/${publicPath}${suffix}`;
          }
          return upstreamUrl(pathname, suffix);
        };

        return { resolveImage, resolveLink };
      }

      function buildPage({ repoPath, slug, title, description, body, group }) {
        const { resolveImage, resolveLink } = makeResolvers(repoPath);
        const rewritten = rewriteMarkdownLinks(body, { resolveImage, resolveLink });
        return {
          slug,
          title,
          description,
          body: rewritten.trim() + '\n',
          upstream: `${upstream}/blob/${commit}/${encodeRepoPath(repoPath)}`,
          group: group ?? null,
          sourcePath: repoPath,
        };
      }

      const pages = [];

      // 1. Intro from README-zh.md
      if (files.has(options.intro)) {
        const raw = fs.readFileSync(path.join(repoRoot, options.intro), 'utf8');
        const clean = stripLeadingHeading(stripHtmlComments(raw));
        pages.push(
          buildPage({
            repoPath: options.intro,
            slug: 'index',
            title: '导读：真正的 Agent Harness 工程',
            description: source.description,
            body: clean,
          }),
        );
      }

      // 2. Chapters s01 … s17 in directory order.
      let index = 0;
      for (const [dir, slug] of chapterDirs) {
        index += 1;
        const repoPath = `${dir}/${options.chapterReadme}`;
        const raw = fs.readFileSync(path.join(repoRoot, repoPath), 'utf8');
        const heading = extractHeading(raw) ?? slug;
        const parsed = parseChapterHeading(heading);
        const body = stripLeadingHeading(stripHtmlComments(raw));
        pages.push(
          buildPage({
            repoPath,
            slug,
            title: parsed.title,
            description: parsed.description ?? `Learn Claude Code 第 ${index} 章`,
            body,
            group: null,
          }),
        );
      }

      return {
        pages,
        assets: [...assets.entries()].map(([outputPath, absolutePath]) => ({ outputPath, absolutePath })),
      };
    },
  };
}

// Re-exported for tests that exercise the fenced-code guard.
export const _internals = { mapProseLines };
