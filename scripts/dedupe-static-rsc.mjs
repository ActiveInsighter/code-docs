import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

/*
 * Deduplicate Next.js static export RSC payload aliases.
 *
 * Next emits an identical `index.txt` next to `__next._full.txt` for every
 * index route, and an identical `__next.docs.txt` payload in every docs HTML
 * segment. Keeping one canonical copy and rewriting the aliases in
 * `.static-docs/edgeone.json` removes that redundancy. The rewrites are later
 * translated to Cloudflare `_redirects` by prepare-cloudflare-static-assets.mjs.
 *
 * The script is defensive: when a future Next version stops emitting either
 * alias family it records no rewrites for that family instead of failing.
 */
const outputRoot = path.resolve('.static-docs');
const docsRoot = path.join(outputRoot, 'docs');
const manifestPath = path.join(outputRoot, 'edgeone.json');
const sharedDocsCanonical = path.join(docsRoot, '__next.docs.txt');

function formatMiB(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(2)} MiB`;
}

async function exists(filePath) {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

async function walk(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const filePath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(filePath)));
    else if (entry.isFile()) files.push(filePath);
  }
  return files;
}

async function sha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

const rewrites = [];
let removedBytes = 0;

if (await exists(docsRoot)) {
  const initialFiles = await walk(docsRoot);

  // 1. index.txt aliases: delete them and route /docs/*/index.txt to the full payload.
  const indexAliases = initialFiles.filter((filePath) => path.basename(filePath) === 'index.txt');
  let removedIndexes = 0;
  for (const indexAlias of indexAliases) {
    const fullPayload = path.join(path.dirname(indexAlias), '__next._full.txt');
    if (!(await exists(fullPayload))) continue;
    const [aliasStat, fullStat] = await Promise.all([stat(indexAlias), stat(fullPayload)]);
    if (aliasStat.size !== fullStat.size || (await sha256(indexAlias)) !== (await sha256(fullPayload))) {
      console.warn(`[rsc-dedupe] Keeping differing alias ${path.relative(outputRoot, indexAlias)}.`);
      continue;
    }
    removedBytes += aliasStat.size;
    removedIndexes += 1;
    await rm(indexAlias);
  }
  if (removedIndexes > 0) {
    rewrites.push({
      source: '/docs/*/index.txt',
      destination: '/docs/:splat/__next._full.txt',
    });
  }
  console.log(`[rsc-dedupe] Removed ${removedIndexes}/${indexAliases.length} index.txt aliases (${formatMiB(removedBytes)}).`);

  // 2. Shared __next.docs.txt payloads: collapse identical copies to one canonical file.
  const sharedAliases = initialFiles.filter((filePath) => path.basename(filePath) === '__next.docs.txt');
  const canonicalSource = sharedAliases[0];
  if (canonicalSource) {
    const canonicalHash = await sha256(canonicalSource);
    const canonicalSize = (await stat(canonicalSource)).size;
    const identical = [];
    for (const candidate of sharedAliases) {
      const candidateStat = await stat(candidate);
      if (candidateStat.size === canonicalSize && (await sha256(candidate)) === canonicalHash) {
        identical.push(candidate);
      }
    }
    if (identical.length === sharedAliases.length) {
      await mkdir(docsRoot, { recursive: true });
      if (canonicalSource !== sharedDocsCanonical) await copyFile(canonicalSource, sharedDocsCanonical);
      let removedSharedBytes = 0;
      for (const candidate of identical) {
        if (candidate === sharedDocsCanonical) continue;
        removedSharedBytes += (await stat(candidate)).size;
        await rm(candidate);
      }
      removedBytes += removedSharedBytes;
      if (sharedAliases.length > 1) {
        rewrites.push({
          source: '/docs/*/__next.docs.txt',
          destination: '/docs/__next.docs.txt',
        });
      }
      console.log(
        `[rsc-dedupe] Collapsed ${sharedAliases.length} identical __next.docs.txt payloads to one canonical copy (${formatMiB(removedSharedBytes)} removed).`,
      );
    } else {
      console.warn('[rsc-dedupe] __next.docs.txt payloads differ; leaving them in place.');
    }
  }
}

await writeFile(manifestPath, `${JSON.stringify({ rewrites }, null, 2)}\n`, 'utf8');
console.log(`[rsc-dedupe] Wrote ${rewrites.length} rewrite rule(s) to edgeone.json; total saved ${formatMiB(removedBytes)}.`);
