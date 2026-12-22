import { mkdtemp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildCloudflareHeaders,
  buildCloudflareRedirects,
  canonicalizeAssetNames,
} from '../scripts/prepare-cloudflare-static-assets.mjs';

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

describe('Cloudflare static assets preparation', () => {
  it('translates proxy rewrites to 200 rules and rejects off-site destinations', () => {
    const output = buildCloudflareRedirects([
      { source: '/docs/*/__next.docs.txt', destination: '/docs/__next.docs.txt' },
    ]);
    expect(output).toContain('/docs/*/__next.docs.txt /docs/__next.docs.txt 200');
    expect(() =>
      buildCloudflareRedirects([{ source: '/a', destination: 'https://evil.example/' }]),
    ).toThrow(/on-site/);
    expect(() =>
      buildCloudflareRedirects([{ source: '/a/*/b/*', destination: '/x' }]),
    ).toThrow(/one splat/);
  });

  it('serves direct markdown with UTF-8 text/markdown headers', () => {
    const headers = buildCloudflareHeaders();
    expect(headers).toContain('/*.md\n  Content-Type: text/markdown; charset=utf-8');
    expect(headers).toContain('/doc-versions.json');
  });

  it('renames $ asset names to ~ and adds rewrites for both requested spellings', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'code-docs-assets-'));
    tempDirs.push(root);
    const nested = path.join(root, '_next', 'static', 'chunks');
    await mkdir(nested, { recursive: true });
    await writeFile(path.join(nested, 'page.$oc$slug.txt'), 'payload');
    await writeFile(path.join(root, '_next', 'static', 'plain.txt'), 'plain');

    const result = await canonicalizeAssetNames(root);
    expect(result.renamed).toBe(1);
    expect(await readdir(nested)).toEqual(['page.~oc~slug.txt']);
    const sources = result.rewrites.map((rewrite: { source: string }) => rewrite.source).sort();
    expect(sources).toEqual([
      '/_next/*/page.$oc$slug.txt',
      '/_next/*/page.%24oc%24slug.txt',
    ]);
    for (const rewrite of result.rewrites) {
      expect(rewrite.destination).toBe('/_next/:splat/page.~oc~slug.txt');
    }
  });
});
