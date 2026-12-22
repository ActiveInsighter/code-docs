import { docs } from 'collections/dynamic';
import { loader } from 'fumadocs-core/source';
import { toFumadocsSource } from 'fumadocs-mdx/runtime/server';

export const source = loader({
  baseUrl: '/docs',
  source: docs.toFumadocsSource(),
  plugins: ({ typedPlugin }) => [
    typedPlugin({
      name: 'collapsed-tutorial-folders',
      transformPageTree: {
        // Sidebar folders start collapsed on desktop and mobile; readers expand
        // them normally. scripts/patch-fumadocs-sidebar.mjs makes the pinned
        // Fumadocs respect this explicit preference for active ancestors.
        folder(node) {
          node.defaultOpen = false;
          return node;
        },
      },
    }),
  ],
});
