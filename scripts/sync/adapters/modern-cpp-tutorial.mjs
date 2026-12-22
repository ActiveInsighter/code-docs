/**
 * Adapter for changkun/modern-cpp-tutorial (《现代 C++ 教程：高速上手 C++11 到 C++26》).
 *
 * Upstream layout (Chinese edition):
 *   book/zh-cn/toc.md            full table of contents (used as the site intro)
 *   book/zh-cn/00-preface.md     preface
 *   book/zh-cn/01-intro.md … 12-cpp26.md
 *   book/zh-cn/appendix1.md … appendix3.md
 *   assets/figures/*.png         figures referenced from the chapters
 *
 * Chapters are grouped into the book's three parts plus the appendices.
 */
import { createBookBuilder, slugSegment } from '../book.mjs';

const GROUPS = [
  {
    slug: 'core',
    title: '第一部分 · 语言核心',
    chapters: ['01-intro', '02-usability', '03-runtime'],
  },
  {
    slug: 'stdlib',
    title: '第二部分 · 标准库',
    chapters: ['04-containers', '05-pointers', '06-regex', '07-thread', '08-filesystem', '09-others'],
  },
  {
    slug: 'standards',
    title: '第三部分 · 按标准版本',
    chapters: ['10-cpp20', '11-cpp23', '12-cpp26'],
  },
  {
    slug: 'appendix',
    title: '附录',
    chapters: ['appendix1', 'appendix2', 'appendix3'],
  },
];

const PREFACE = '00-preface';

export function createModernCppTutorialAdapter() {
  return {
    name: 'modern-cpp-tutorial',

    async generate({ source, repoRoot, commit }) {
      const builder = createBookBuilder({ source, repoRoot, commit });
      const directory = 'book/zh-cn';
      const pageOf = (slug) => ({ type: 'page', slug: slugSegment(slug), file: `${directory}/${slug}.md` });

      const tree = [];
      if (builder.files.has(`${directory}/${PREFACE}.md`)) {
        tree.push(pageOf(PREFACE));
      }
      for (const group of GROUPS) {
        const children = group.chapters
          .map((chapter) => pageOf(chapter))
          .filter((page) => builder.files.has(page.file));
        if (children.length > 0) {
          tree.push({ type: 'folder', slug: group.slug, title: group.title, children });
        }
      }

      return builder.build({
        root: {
          file: `${directory}/toc.md`,
          title: '现代 C++ 教程：高速上手 C++11 到 C++26',
          description: source.description,
        },
        tree,
      });
    },
  };
}

export const _internals = { GROUPS };
