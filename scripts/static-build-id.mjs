import { createHash } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const defaultProjectRoot = path.resolve(scriptDirectory, '..');

const SHELL_ENTRIES = [
  'app',
  'components',
  'lib',
  'styles',
  'sources.json',
  'package.json',
  'package-lock.json',
  'next.config.static.mjs',
  'postcss.config.mjs',
  'source.config.ts',
  'tsconfig.json',
  'scripts/static-docs-config.mjs',
  'scripts/static-root-layout.tsx',
];

const ROUTE_ROOTS = ['content/docs'];

async function exists(filePath) {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

async function walkFiles(current) {
  if (!(await exists(current))) return [];
  const currentStat = await stat(current);
  if (currentStat.isFile()) return [current];

  const files = [];
  const entries = await readdir(current, { withFileTypes: true });
  entries.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
  for (const entry of entries) {
    const filePath = path.join(current, entry.name);
    if (entry.isDirectory()) files.push(...(await walkFiles(filePath)));
    else if (entry.isFile()) files.push(filePath);
  }
  return files;
}

function addField(hash, label, value) {
  hash.update(label);
  hash.update('\0');
  hash.update(value);
  hash.update('\0');
}

/**
 * Build ID for the shared static application shell.
 *
 * Code and configuration bytes are hashed; documentation source files
 * contribute only their paths, so editing a document body keeps the shared
 * `_next/static/<build-id>` namespace stable while adding or removing a route,
 * or changing code/styles/dependencies, produces a new namespace.
 */
export async function computeStaticBuildId(projectRoot = defaultProjectRoot) {
  const hash = createHash('sha256');
  addField(hash, 'format', 'code-docs-static-shell-v1');

  for (const entry of SHELL_ENTRIES) {
    const absoluteEntry = path.join(projectRoot, entry);
    const files = await walkFiles(absoluteEntry);
    for (const filePath of files) {
      const relativePath = path.relative(projectRoot, filePath).replaceAll('\\', '/');
      addField(hash, 'shell-path', relativePath);
      hash.update(await readFile(filePath));
      hash.update('\0');
    }
  }

  const routePaths = [];
  for (const routeRoot of ROUTE_ROOTS) {
    const absoluteRoot = path.join(projectRoot, routeRoot);
    for (const filePath of await walkFiles(absoluteRoot)) {
      const relativePath = path.relative(projectRoot, filePath).replaceAll('\\', '/');
      if (/\.(md|mdx)$/i.test(relativePath)) routePaths.push(relativePath);
    }
  }
  routePaths.sort();
  for (const routePath of routePaths) addField(hash, 'route-path', routePath);

  return `code-docs-static-${hash.digest('hex').slice(0, 16)}`;
}

async function main() {
  console.log(await computeStaticBuildId());
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error('[static-build-id] Failed to compute build id.', error);
    process.exitCode = 1;
  });
}
