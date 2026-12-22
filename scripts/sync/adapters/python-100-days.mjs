/**
 * Adapter for jackfrued/Python-100-Days.
 *
 * Upstream layout:
 *   README.md                  intro + full day-by-day table of contents
 *   Day01-20/01.初识Python.md   numbered chapters (H2 title, H3 sections)
 *   Day21-30/…                 …
 *   Day91-100/…                100 chapters in nine Day ranges
 *   番外篇/*.md                extra articles
 *   公开课/<course>/*.md       open-class notes
 *   Python学习资源汇总.md / 更新日志.md
 *
 * Each Day range becomes a sidebar folder; page slugs use the chapter number
 * (01, 62-1, 62-2 …). Referenced images / attachments are copied into
 * public/images/python-100-days and public/files/python-100-days.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createBookBuilder, slugSegment } from '../book.mjs';
import { splitFrontmatter } from '../lib.mjs';

const DAY_PARTS = [
  ['Day01-20', 'Day01–20 · Python 语言基础'],
  ['Day21-30', 'Day21–30 · Python 语言应用'],
  ['Day31-35', 'Day31–35 · 其他相关内容'],
  ['Day36-45', 'Day36–45 · 数据库基础和进阶'],
  ['Day46-60', 'Day46–60 · 实战 Django'],
  ['Day61-65', 'Day61–65 · 网络数据采集'],
  ['Day66-80', 'Day66–80 · Python 数据分析'],
  ['Day81-90', 'Day81–90 · 机器学习'],
  ['Day91-100', 'Day91–100 · 团队项目开发'],
];

function naturalCompare(left, right) {
  return left.localeCompare(right, 'zh-Hans-CN', { numeric: true });
}

function firstHeading(markdown) {
  const match = /^(#{1,6})\s+(.+?)\s*#*\s*$/mu.exec(markdown);
  if (!match) return null;
  return { level: match[1].length, title: match[2].replace(/\s+/g, ' ').trim() };
}

function pageMeta(file, repoRoot) {
  const raw = fs.readFileSync(path.join(repoRoot, file), 'utf8');
  const { body } = splitFrontmatter(raw);
  const heading = firstHeading(body);
  const title = heading?.title ?? path.posix.basename(file, '.md');
  const headingLevel = heading?.level ?? 1;
  return {
    title,
    // After the chapter title (H2/H3) is stripped, promote the remaining
    // sections so the first section level becomes H2 under the page title.
    headingShift: headingLevel === 1 ? 0 : 1 - headingLevel,
  };
}

function daySlug(file, used) {
  const base = path.posix.basename(file, '.md');
  const number = /^(\d+(?:-\d+)?)/.exec(base)?.[1];
  const trailing = /-(\d+)\s*$/u.exec(base)?.[1];
  let slug = number ? (trailing && trailing !== number ? `${number}-${trailing}` : number) : slugSegment(base, 'day');
  let candidate = slug;
  let counter = 2;
  while (used.has(candidate)) {
    candidate = `${slug}-${counter}`;
    counter += 1;
  }
  used.add(candidate);
  return candidate;
}

export function createPython100DaysAdapter() {
  return {
    name: 'python-100-days',

    async generate({ source, repoRoot, commit }) {
      const builder = createBookBuilder({ source, repoRoot, commit });
      const tree = [];

      // 1. Nine Day ranges.
      for (const [directory, title] of DAY_PARTS) {
        const prefix = `${directory}/`;
        const files = [...builder.files]
          .filter((file) => file.startsWith(prefix) && /\.md$/iu.test(file) && !file.slice(prefix.length).includes('/'))
          .sort((left, right) => naturalCompare(path.posix.basename(left), path.posix.basename(right)));
        if (files.length === 0) continue;
        const used = new Set();
        const pages = files.map((file) => ({
          type: 'page',
          slug: daySlug(file, used),
          file,
          ...pageMeta(file, repoRoot),
        }));
        tree.push({ type: 'folder', slug: slugSegment(directory, 'part'), title, children: pages });
      }

      // 2. 番外篇 (extra articles).
      const extraFiles = [...builder.files]
        .filter((file) => file.startsWith('番外篇/') && /\.md$/iu.test(file) && !file.slice('番外篇/'.length).includes('/'))
        .sort((left, right) => naturalCompare(path.posix.basename(left), path.posix.basename(right)));
      if (extraFiles.length > 0) {
        tree.push({
          type: 'folder',
          slug: 'extras',
          title: '番外篇',
          children: extraFiles.map((file, index) => ({
            type: 'page',
            slug: `extra-${String(index + 1).padStart(2, '0')}`,
            file,
            ...pageMeta(file, repoRoot),
          })),
        });
      }

      // 3. 公开课 (open-class notes), de-duplicated by content.
      const classFiles = [...builder.files]
        .filter((file) => file.startsWith('公开课/') && /\.md$/iu.test(file))
        .sort(naturalCompare);
      const seenHashes = new Set();
      const classPages = [];
      for (const file of classFiles) {
        const raw = fs.readFileSync(path.join(repoRoot, file), 'utf8').replace(/\s+/g, ' ').trim();
        if (seenHashes.has(raw)) continue;
        seenHashes.add(raw);
        classPages.push({
          type: 'page',
          slug: `class-${String(classPages.length + 1).padStart(2, '0')}`,
          file,
          ...pageMeta(file, repoRoot),
        });
      }
      if (classPages.length > 0) {
        tree.push({ type: 'folder', slug: 'open-class', title: '公开课', children: classPages });
      }

      // 4. Root-level reference pages.
      for (const [file, slug] of [
        ['Python学习资源汇总.md', 'resources'],
        ['更新日志.md', 'changelog'],
      ]) {
        if (!builder.files.has(file)) continue;
        tree.push({ type: 'page', slug, file, ...pageMeta(file, repoRoot) });
      }

      return builder.build({
        root: {
          file: 'README.md',
          title: '导读：Python 100 天从新手到大师',
          description: source.description,
        },
        tree,
      });
    },
  };
}

export const _internals = { DAY_PARTS, daySlug, firstHeading, pageMeta };
