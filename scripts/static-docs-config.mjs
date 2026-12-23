/**
 * Configuration shared by the static documentation build and its tests.
 *
 * The regular application remains a hybrid Next.js application. This config
 * deliberately contains only features supported by Next.js static export.
 */
export function getStaticDocsConfig() {
  return {
    output: 'export',
    trailingSlash: true,
    // CI typechecks the application once before merging the shards.
    typescript: { ignoreBuildErrors: process.env.STATIC_DOCS_SKIP_TYPECHECK === '1' },
    // All builds use the deterministic application identity computed from the
    // shell sources so unchanged shared chunks keep stable URLs across deploys.
    generateBuildId: () => process.env.STATIC_DOCS_BUILD_ID ?? 'code-docs-static-local',
    images: {
      unoptimized: true,
    },
    experimental: {
      // Persist Turbopack compiler work across CI builds.
      turbopackFileSystemCacheForBuild: true,
      staticGenerationRetryCount: 1,
      staticGenerationMaxConcurrency: 2,
      staticGenerationMinPagesPerWorker: 50,
    },
  };
}

const dynamicRoutePrefixes = [
  'app/api',
  // The markdown routes are generated directly from `content/docs` by
  // scripts/static-docs-markdown.mjs, so they are not exported as handlers.
  'app/llms.mdx',
  // The same Android profile is written directly by the static build.
  'app/android',
];

function isWithin(childPath, ancestorPath) {
  return childPath === ancestorPath || childPath.startsWith(`${ancestorPath}/`);
}

export function shouldIncludeInStaticDocsProject(relativePath) {
  const normalizedPath = relativePath.replaceAll('\\', '/').replace(/\/+$/, '');
  return !dynamicRoutePrefixes.some((prefix) => isWithin(normalizedPath, prefix));
}
