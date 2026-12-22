#!/usr/bin/env node
/**
 * Sync tutorial content from upstream GitHub repositories into this site.
 *
 *   node scripts/sync-content.mjs                 # sync every enabled source
 *   node scripts/sync-content.mjs --source <id>   # sync one source
 *   node scripts/sync-content.mjs --force         # re-sync even at the same commit
 *   node scripts/sync-content.mjs --check         # read-only: exit 1 when out of date
 *
 * The source list lives in sources.json. Each source names an adapter in
 * scripts/sync/adapters/ that turns the upstream checkout into pages plus
 * assets. Outputs:
 *
 *   content/docs/<id>/index.mdx + <slug>.mdx   synced pages with frontmatter
 *   content/docs/<id>/meta.json                sidebar folder (root: true)
 *   content/docs/meta.json                     list of enabled sources
 *   public/images/<id>/…                       copied figures
 *   .sync/state.json                           last synced upstream commit
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { yamlString } from './sync/lib.mjs';
import { createLearnClaudeCodeAdapter } from './sync/adapters/learn-claude-code.mjs';
import { createGenericDocsAdapter } from './sync/adapters/generic-docs.mjs';
import { createJavaScriptInfoAdapter } from './sync/adapters/javascript-info.mjs';
import { createPython100DaysAdapter } from './sync/adapters/python-100-days.mjs';
import { createJavaGuideAdapter } from './sync/adapters/javaguide.mjs';
import { createToBeBetterJavaerAdapter } from './sync/adapters/to-be-better-javaer.mjs';
import { createModernCppTutorialAdapter } from './sync/adapters/modern-cpp-tutorial.mjs';
import { createWonderfulSqlAdapter } from './sync/adapters/wonderful-sql.mjs';
import { createTypeScriptTutorialAdapter } from './sync/adapters/typescript-tutorial.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const registryPath = path.join(projectRoot, 'sources.json');
const statePath = path.join(projectRoot, '.sync', 'state.json');
const tempRoot = path.join(projectRoot, '.sync-tmp');
const contentRoot = path.join(projectRoot, 'content', 'docs');
const publicRoot = path.join(projectRoot, 'public');

const ADAPTERS = {
  'learn-claude-code': createLearnClaudeCodeAdapter,
  'javascript-info': createJavaScriptInfoAdapter,
  'generic-docs': createGenericDocsAdapter,
  'python-100-days': createPython100DaysAdapter,
  javaguide: createJavaGuideAdapter,
  'to-be-better-javaer': createToBeBetterJavaerAdapter,
  'modern-cpp-tutorial': createModernCppTutorialAdapter,
  'wonderful-sql': createWonderfulSqlAdapter,
  'typescript-tutorial': createTypeScriptTutorialAdapter,
};

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,40}$/u;

function log(message) {
  console.log(`[sync] ${message}`);
}

function parseArgs(argv) {
  const options = { force: false, check: false, source: null };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === '--force') options.force = true;
    else if (value === '--check') options.check = true;
    else if (value === '--source') options.source = argv[++index];
    else throw new Error(`Unknown argument: ${value}`);
  }
  return options;
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fsp.readFile(file, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') return fallback;
    throw error;
  }
}

function validateRegistry(registry) {
  if (!registry || registry.version !== 1 || !Array.isArray(registry.sources)) {
    throw new Error('sources.json must be { "version": 1, "sources": [...] }.');
  }
  const seen = new Set();
  for (const source of registry.sources) {
    const label = source?.id ?? '(missing id)';
    if (!ID_PATTERN.test(source?.id ?? '')) throw new Error(`Invalid source id: ${label}`);
    if (seen.has(source.id)) throw new Error(`Duplicate source id: ${source.id}`);
    seen.add(source.id);
    if (!/^[\w.-]+\/[\w.-]+$/u.test(source.repo ?? '')) throw new Error(`[${label}] repo must be "owner/name".`);
    if (!source.title || !source.description || !source.ref) {
      throw new Error(`[${label}] title, description and ref are required.`);
    }
    if (!ADAPTERS[source.adapter]) {
      throw new Error(`[${label}] Unknown adapter "${source.adapter}". Available: ${Object.keys(ADAPTERS).join(', ')}`);
    }
  }
  return registry.sources.filter((source) => source.enabled !== false);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...options });
  if (result.status !== 0) {
    const error = new Error(`${command} ${args.join(' ')} failed: ${(result.stderr || result.stdout || '').trim()}`);
    error.code = 'COMMAND_FAILED';
    throw error;
  }
  return result.stdout ?? '';
}

/** Resolve the commit SHA for a ref without spending GitHub API rate limit. */
function resolveCommit(repo, ref) {
  for (const candidate of [`refs/heads/${ref}`, `refs/tags/${ref}`, ref]) {
    try {
      const out = run('git', ['ls-remote', `https://github.com/${repo}.git`, candidate]);
      const line = out.split('\n').find((entry) => entry.trim());
      if (line) {
        const sha = line.split('\t')[0].trim();
        if (/^[0-9a-f]{40}$/iu.test(sha)) return sha;
      }
    } catch {
      // try the next spelling
    }
  }
  throw new Error(`Could not resolve ${repo}@${ref}.`);
}

async function downloadTarball(repo, commit, destination) {
  const url = `https://codeload.github.com/${repo}/tar.gz/${commit}`;
  const headers = { 'User-Agent': 'code-docs-sync' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const response = await fetch(url, { headers, redirect: 'follow' });
  if (!response.ok) throw new Error(`Download failed for ${url}: HTTP ${response.status}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  await fsp.mkdir(path.dirname(destination), { recursive: true });
  await fsp.writeFile(destination, buffer);
}

/** Extract a GitHub tarball and return the single top-level directory. */
async function extractTarball(tarball, destination) {
  await fsp.rm(destination, { recursive: true, force: true });
  await fsp.mkdir(destination, { recursive: true });
  run('tar', ['-xzf', tarball, '-C', destination]);
  const entries = (await fsp.readdir(destination, { withFileTypes: true })).filter((entry) => entry.isDirectory());
  if (entries.length !== 1) throw new Error(`Unexpected tarball layout in ${destination}.`);
  return path.join(destination, entries[0].name);
}

const SLUG_SEGMENT = /^[a-z0-9][a-z0-9-]*$/u;

function pageFilename(slug) {
  const segments = String(slug).split('/');
  if (segments.length === 0 || segments.some((segment) => !SLUG_SEGMENT.test(segment))) {
    throw new Error(`Invalid page slug: ${slug}`);
  }
  return `${slug}.mdx`;
}

function metaFilename(id, metaPath) {
  if (!metaPath) return path.posix.join('content', 'docs', id, 'meta.json');
  const segments = String(metaPath).split('/');
  if (segments.some((segment) => !SLUG_SEGMENT.test(segment))) {
    throw new Error(`Invalid meta path for ${id}: ${metaPath}`);
  }
  return path.posix.join('content', 'docs', id, metaPath, 'meta.json');
}

function renderPage(page) {
  const lines = [
    '---',
    `title: ${yamlString(page.title)}`,
    `description: ${yamlString(page.description)}`,
  ];
  if (page.upstream) lines.push(`upstream: ${yamlString(page.upstream)}`);
  lines.push('---', '', page.body.trim(), '');
  return lines.join('\n');
}

async function removeOutputs(root, outputs) {
  for (const relative of outputs ?? []) {
    const target = path.resolve(root, relative);
    if (!target.startsWith(root + path.sep)) continue;
    await fsp.rm(target, { force: true });
  }
}

async function writeFileEnsure(file, content) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  await fsp.writeFile(file, content);
}

async function syncSource({ source, state, options }) {
  const adapter = ADAPTERS[source.adapter]();
  let commit;
  let repoRoot;
  let tempDirectory = null;

  if (source.options?.localPath) {
    repoRoot = path.resolve(projectRoot, source.options.localPath);
    if (!fs.existsSync(repoRoot)) throw new Error(`[${source.id}] localPath does not exist: ${repoRoot}`);
    commit = 'local';
  } else {
    commit = resolveCommit(source.repo, source.ref);
  }

  const previous = state.sources[source.id];
  const pageDir = path.join(contentRoot, source.id);

  if (!options.force && !options.check && previous?.commit === commit && fs.existsSync(path.join(pageDir, 'meta.json'))) {
    log(`${source.id}: already at ${commit.slice(0, 12)} (${source.repo}@${source.ref}); nothing to do.`);
    return { id: source.id, commit, changed: false, skipped: true };
  }

  if (options.check) {
    const upToDate = previous?.commit === commit && fs.existsSync(path.join(pageDir, 'meta.json'));
    log(`${source.id}: upstream ${commit.slice(0, 12)}, synced ${previous?.commit?.slice(0, 12) ?? '(never)'} → ${upToDate ? 'up to date' : 'OUT OF DATE'}.`);
    return { id: source.id, commit, changed: !upToDate, outOfDate: !upToDate };
  }

  if (!repoRoot) {
    tempDirectory = path.join(tempRoot, source.id);
    const tarball = path.join(tempDirectory, 'source.tar.gz');
    await downloadTarball(source.repo, commit, tarball);
    repoRoot = await extractTarball(tarball, path.join(tempDirectory, 'extract'));
  }

  const result = await adapter.generate({ source, repoRoot, commit });
  if (!Array.isArray(result.pages) || result.pages.length === 0) {
    throw new Error(`[${source.id}] adapter produced no pages.`);
  }

  const outputs = [];
  const seenSlugs = new Set();
  const pageFiles = [];
  for (const page of result.pages) {
    if (seenSlugs.has(page.slug)) throw new Error(`[${source.id}] duplicate page slug: ${page.slug}`);
    seenSlugs.add(page.slug);
    const content = renderPage(page);
    const relative = path.posix.join('content', 'docs', source.id, pageFilename(page.slug));
    await writeFileEnsure(path.join(projectRoot, relative), content);
    outputs.push(relative);
    pageFiles.push({ slug: page.slug, content });
  }

  if (Array.isArray(result.metas) && result.metas.length > 0) {
    // Adapters with a nested page tree provide every folder's meta.json.
    for (const { path: metaPath = '', meta } of result.metas) {
      const relative = metaFilename(source.id, metaPath);
      await writeFileEnsure(path.join(projectRoot, relative), `${JSON.stringify(meta, null, 2)}\n`);
      outputs.push(relative);
    }
  } else {
    // Flat layout: one root folder holding every page in order.
    const meta = {
      title: source.title,
      description: source.description,
      root: true,
      pages: result.pages.map((page) => page.slug),
      defaultOpen: false,
    };
    const metaRelative = path.posix.join('content', 'docs', source.id, 'meta.json');
    await writeFileEnsure(path.join(projectRoot, metaRelative), `${JSON.stringify(meta, null, 2)}\n`);
    outputs.push(metaRelative);
  }

  for (const asset of result.assets ?? []) {
    const destinationRelative = path.posix.join('public', asset.outputPath);
    const destination = path.join(projectRoot, destinationRelative);
    await fsp.mkdir(path.dirname(destination), { recursive: true });
    await fsp.copyFile(asset.absolutePath, destination);
    outputs.push(destinationRelative);
  }

  // Remove files from the previous sync that are no longer produced.
  const nextOutputs = new Set(outputs);
  await removeOutputs(projectRoot, (previous?.outputs ?? []).filter((relative) => !nextOutputs.has(relative)));

  if (tempDirectory) await fsp.rm(tempDirectory, { recursive: true, force: true });

  const contentHash = createHash('sha256');
  for (const file of [...pageFiles].sort((a, b) => a.slug.localeCompare(b.slug))) {
    contentHash.update(file.slug);
    contentHash.update('\0');
    contentHash.update(file.content);
    contentHash.update('\0');
  }

  const contentDigest = contentHash.digest('hex');
  const changed = !previous?.contentHash || previous.contentHash !== contentDigest;
  state.sources[source.id] = {
    repo: source.repo,
    ref: source.ref,
    adapter: source.adapter,
    commit,
    syncedAt: new Date().toISOString(),
    contentHash: contentDigest,
    pages: result.pages.length,
    assets: (result.assets ?? []).length,
    outputs: outputs.sort(),
  };

  log(
    `${source.id}: synced ${result.pages.length} pages, ${(result.assets ?? []).length} assets from ${source.repo}@${commit.slice(0, 12)}` +
      `${changed ? '' : ' (content unchanged)'}.`,
  );
  return { id: source.id, commit, changed, skipped: false, pages: result.pages.length, assets: (result.assets ?? []).length };
}

async function writeRootMeta(sources) {
  const meta = {
    title: '开源教程',
    description: '同步自开源仓库的编程与 AI 工程教程。',
    pages: sources.map((source) => source.id),
    defaultOpen: false,
  };
  await writeFileEnsure(path.join(contentRoot, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const registry = await readJson(registryPath, null);
  const allSources = registry?.sources ?? [];
  const sources = validateRegistry(registry);
  if (options.source && !sources.some((source) => source.id === options.source)) {
    throw new Error(`Unknown or disabled source: ${options.source}`);
  }
  const selected = options.source ? sources.filter((source) => source.id === options.source) : sources;

  const state = await readJson(statePath, { version: 1, sources: {} });
  state.version = 1;
  state.sources ??= {};

  const results = [];
  for (const source of selected) {
    results.push(await syncSource({ source, state, options }));
  }

  if (options.check) {
    const outdated = results.filter((result) => result.outOfDate);
    if (outdated.length > 0) {
      log(`Out of date: ${outdated.map((item) => item.id).join(', ')}. Run \`npm run sync\` and commit the result.`);
      process.exitCode = 1;
    } else {
      log('All sources are up to date.');
    }
    return;
  }

  // Drop outputs of sources that disappeared from sources.json.
  const enabledIds = new Set(sources.map((source) => source.id));
  for (const [id, previous] of Object.entries(state.sources)) {
    if (enabledIds.has(id)) continue;
    await removeOutputs(projectRoot, previous.outputs ?? []);
    await fsp.rm(path.join(contentRoot, id), { recursive: true, force: true });
    await fsp.rm(path.join(publicRoot, 'images', id), { recursive: true, force: true });
    delete state.sources[id];
  }

  await writeRootMeta(sources);
  await fsp.mkdir(path.dirname(statePath), { recursive: true });
  await fsp.writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`);

  const changed = results.filter((result) => result.changed && !result.skipped);
  log(`Done. ${changed.length} source(s) changed: ${changed.map((item) => item.id).join(', ') || '(none)'}.`);
  // Machine-readable line for workflows.
  console.log(`SYNC_CHANGED=${changed.length > 0 ? 'true' : 'false'}`);
  console.log(`SYNC_SUMMARY=${changed.map((item) => `${item.id}@${item.commit.slice(0, 7)}`).join(',')}`);
}

main().catch((error) => {
  console.error('[sync] Failed:', error?.message ?? error);
  process.exitCode = 1;
});
