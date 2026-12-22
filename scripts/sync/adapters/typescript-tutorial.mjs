/**
 * Adapter for xcatliu/typescript-tutorial (《TypeScript 入门教程》).
 *
 * Upstream layout mirrors pagic.config.tsx's sidebar:
 *   README.md                     book intro
 *   introduction/README.md + 3 chapters (+ why-typescript.md)
 *   basics/README.md + 10 chapters
 *   advanced/README.md + 10 chapters
 *   engineering/README.md + 2 chapters
 *   thanks/README.md
 *
 * Each part becomes a sidebar folder whose index page is the part's README.
 */
import { createBookBuilder, slugSegment } from '../book.mjs';

const PARTS = [
  {
    slug: 'introduction',
    title: '简介',
    chapters: [
      'what-is-typescript',
      'why-typescript',
      'get-typescript',
      'hello-typescript',
    ],
  },
  {
    slug: 'basics',
    title: '基础',
    chapters: [
      'primitive-data-types',
      'any',
      'type-inference',
      'union-types',
      'type-of-object-interfaces',
      'type-of-array',
      'type-of-function',
      'type-assertion',
      'declaration-files',
      'built-in-objects',
    ],
  },
  {
    slug: 'advanced',
    title: '进阶',
    chapters: [
      'type-aliases',
      'string-literal-types',
      'tuple',
      'enum',
      'class',
      'class-and-interfaces',
      'generics',
      'declaration-merging',
      'decorator',
      'further-reading',
    ],
  },
  {
    slug: 'engineering',
    title: '工程',
    chapters: ['lint', 'compiler-options'],
  },
  {
    slug: 'thanks',
    title: '感谢',
    chapters: [],
  },
];

export function createTypeScriptTutorialAdapter() {
  return {
    name: 'typescript-tutorial',

    async generate({ source, repoRoot, commit }) {
      const builder = createBookBuilder({ source, repoRoot, commit });
      const tree = [];

      for (const part of PARTS) {
        const indexFile = `${part.slug}/README.md`;
        const children = [];
        for (const chapter of part.chapters) {
          const file = `${part.slug}/${chapter}.md`;
          if (!builder.files.has(file)) continue;
          children.push({
            type: 'page',
            slug: slugSegment(chapter),
            file,
            ...(chapter === 'why-typescript' ? { title: '为什么要用 TypeScript' } : {}),
          });
        }
        if (!builder.files.has(indexFile) && children.length === 0) continue;
        tree.push({
          type: 'folder',
          slug: part.slug,
          title: part.title,
          page: builder.files.has(indexFile) ? { file: indexFile, title: part.title } : undefined,
          children,
        });
      }

      return builder.build({
        root: {
          file: 'README.md',
          title: 'TypeScript 入门教程',
          description: source.description,
        },
        tree,
      });
    },
  };
}

export const _internals = { PARTS };
