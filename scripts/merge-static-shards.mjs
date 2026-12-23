import { mkdir, readFile, readdir, rename, stat } from 'node:fs/promises';
import path from 'node:path';

// Shard zero owns the shell and Markdown. Other shards contribute routes
// and potentially additional chunks. Never overwrite a conflicting asset.
async function merge(from, to) {
  await mkdir(to, { recursive: true });
  for (const entry of await readdir(from, { withFileTypes: true })) {
    const src = path.join(from, entry.name);
    const dst = path.join(to, entry.name);
    if (entry.isDirectory()) {
      await merge(src, dst);
      continue;
    }
    if (!entry.isFile()) throw new Error(`Unexpected entry: ${src}`);
    try {
      await stat(dst);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      await rename(src, dst);
      continue;
    }
    if (!(await readFile(src)).equals(await readFile(dst))) throw new Error(`Shard mismatch: ${dst}`);
  }
}

const root = '.static-docs';
for (const shard of process.argv.slice(2)) await merge(shard, root);
const json = async file => JSON.parse(await readFile(path.join(root, file), 'utf8'));
const routes = Object.keys((await json('doc-versions.json')).pages);
const search = await json('search-index.json');
if (routes.length !== search.pages || !routes.length) throw new Error('Search and Markdown counts differ');
for (const route of routes) {
  for (const file of ['index.html', 'index.txt']) {
    if (!(await stat(path.join(root, route, file))).size) throw new Error(`Empty ${route}/${file}`);
  }
}
console.log(`Verified ${routes.length} HTML and RSC routes.`);
