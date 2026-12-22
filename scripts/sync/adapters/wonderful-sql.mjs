/**
 * Adapter for datawhalechina/wonderful-sql (《wonderful-sql：从 0 到 1 掌握 SQL》).
 *
 * Upstream layout:
 *   README.md                  intro + course outline (links point at GitHub blobs)
 *   ch00_环境搭建.md … ch06_决胜秋招.md   seven chapters
 *   materials/                  reference answers, appendices, Navicat notes, SQL scripts
 *   practice-questions/         extra interview questions
 *   img/                        figures referenced by the chapters
 *
 * Links to the repository's own GitHub blob URLs are mapped to internal routes
 * (chapters) or copied attachments (SQL scripts / PDF materials).
 */
import { createBookBuilder, slugSegment } from '../book.mjs';

const CHAPTERS = [
  'ch00_环境搭建.md',
  'ch01_初识数据库.md',
  'ch02_基础查询与排序.md',
  'ch03_复杂一点的查询.md',
  'ch04_集合运算.md',
  'ch05_SQL高级处理.md',
  'ch06_决胜秋招.md',
];

const MATERIAL_PAGES = [
  ['materials/参考答案.md', 'answers', '参考答案'],
  ['materials/附录1：SQL语法规范.md', 'appendix-1', '附录 1：SQL 语法规范'],
  ['materials/附录2： [选学] 使用 Python 连接 MySQL.md', 'appendix-2', '附录 2：使用 Python 连接 MySQL'],
  ['materials/free_navicat_download/baidu_cloud_url.md', 'navicat', 'Navicat Premium Lite 下载'],
];

export function createWonderfulSqlAdapter() {
  return {
    name: 'wonderful-sql',

    async generate({ source, repoRoot, commit }) {
      const builder = createBookBuilder({ source, repoRoot, commit });
      const tree = [];

      for (const file of CHAPTERS) {
        if (!builder.files.has(file)) continue;
        const chapter = /^ch(\d+)_/u.exec(file)?.[1] ?? file;
        tree.push({ type: 'page', slug: slugSegment(`ch${chapter}`), file });
      }

      const materialChildren = [];
      for (const [file, slug, title] of MATERIAL_PAGES) {
        if (builder.files.has(file)) materialChildren.push({ type: 'page', slug, file, title });
      }
      if (builder.files.has('materials/readme.md') || materialChildren.length > 0) {
        tree.push({
          type: 'folder',
          slug: 'materials',
          title: '课程材料',
          page: builder.files.has('materials/readme.md')
            ? { file: 'materials/readme.md', title: '课程材料说明' }
            : undefined,
          children: materialChildren,
        });
      }

      if (builder.files.has('practice-questions/question_list.md')) {
        tree.push({
          type: 'folder',
          slug: 'practice',
          title: '练习题',
          page: {
            file: 'practice-questions/question_list.md',
            title: 'SQL 练习题',
            description: 'wonderful-sql 课后练习与面试真题汇总',
          },
        });
      }

      return builder.build({
        root: {
          file: 'README.md',
          title: 'wonderful-sql：从 0 到 1 掌握 SQL',
          description: source.description,
        },
        tree,
      });
    },
  };
}

export const _internals = { CHAPTERS, MATERIAL_PAGES };
