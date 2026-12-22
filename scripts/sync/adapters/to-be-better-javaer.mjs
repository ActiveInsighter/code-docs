/**
 * Adapter for itwanger/toBeBetterJavaer (《二哥的 Java 进阶之路》).
 *
 * The upstream repository keeps its reading order in
 * `docs/src/.vuepress/sidebar.ts` (plus per-section sidebars for 学习路线,
 * 面渣逆袭, AI 专栏, PaiCLI, 知识星球, PDF 下载 …). The adapter evaluates that
 * data module so the site mirrors the official grouping and titles.
 *
 *   docs/src/home.md           used as the site intro
 *   docs/src/<section>/…       pages, grouped by the upstream sidebar
 *   docs/src/sidebar/…         column articles (AI, 面渣逆袭, 上交大生存手册 …)
 *
 * Pages not listed in the upstream sidebar (legacy articles, unlisted AI
 * posts, 求职 section) are still synced: directory sections are added for
 * them and anything left lands in a final「更多文章」archive folder.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  createBookBuilder,
  parseFrontmatter,
  slugFromFile,
  slugSegment,
} from '../book.mjs';
import { splitFrontmatter } from '../lib.mjs';
import {
  createSidebarContext,
  directoryTreeFromFiles,
  getDefaultExport,
  resolveSidebarItems,
  runSidebarModule,
  sidebarStubs,
} from '../vuepress-sidebar.mjs';

const SITE_ROOT = 'docs/src';

const TOP_SECTIONS = {
  '一、前言': { slug: 'preface', title: '前言' },
  '二、Java基础': { slug: 'java-basics', title: 'Java 基础' },
  '三、Java进阶': { slug: 'java-advanced', title: 'Java 进阶' },
  '四、MySQL': { slug: 'mysql', title: 'MySQL' },
  '五、Redis': { slug: 'redis', title: 'Redis' },
  '六、计算机基础': { slug: 'cs-basics', title: '计算机基础' },
  '七、AI Agent': { slug: 'ai-agent', title: 'AI Agent' },
  '八、求职面试': { slug: 'interview', title: '求职面试' },
  '九、学习建议': { slug: 'learning-advice', title: '学习建议' },
  '十、知识库搭建': { slug: 'site-building', title: '知识库搭建' },
  '十一、联系作者': { slug: 'author', title: '联系作者' },
};

const GROUP_SLUGS = {
  重要知识点: 'important',
  源码分析: 'source-code',
  '2.1 Java概述及环境配置': 'overview',
  '2.2 Java语法基础': 'java-syntax',
  '2.3 数组&字符串': 'array-string',
  '2.4 面向对象编程': 'oop',
  '2.5 集合框架（容器）': 'collection',
  '2.6 Java IO': 'io',
  '2.7 异常处理': 'exception',
  '2.8 常用工具类': 'common-tools',
  '2.9 Java新特性': 'java8',
  '2.10 网络编程': 'socket',
  '2.11 NIO': 'nio',
  '2.12 Java重要知识点': 'basic-extra-meal',
  '2.13 并发编程': 'thread',
  '2.14 JVM': 'jvm',
  '3.1 开发/构建工具': 'dev-tools',
  '3.1.1 IDE': 'ide',
  '3.1.2 Maven': 'maven',
  '3.1.3 Git': 'git',
  '3.1.4 Nginx': 'nginx',
  '3.2 辅助工具': 'aux-tools',
  '3.3 开源轮子': 'open-source-libs',
  '3.4 Spring': 'spring',
  '3.5 Spring Boot': 'springboot',
  '3.6 Netty': 'netty',
  '3.7 MongoDB': 'mongodb',
  '3.8 消息队列': 'mq',
  '3.9 微服务/分布式': 'microservice',
  '7.1 Claude Code': 'claude-code',
  '7.2 Codex': 'codex',
  '7.3 Harness': 'harness',
  '7.4 IDEA插件': 'idea-plugins',
  '7.5 Qoder': 'qoder',
  '7.6 Skills': 'skills',
  '7.7 RAG': 'rag',
  '7.8 OpenClaw': 'openclaw',
  '7.9 LLM': 'llm',
  '7.10 面试篇': 'ai-interview',
  '7.11 AI工具': 'ai-tools',
  '7.12 Token套餐': 'token-plans',
  '7.13 其他': 'ai-other',
  '面试题&八股文': 'interview-questions',
  优质面经: 'mianjing',
  面试准备: 'interview-prep',
  城市选择: 'cityselect',
  'Java学习路线': 'java',
  'AI Agent学习路线': 'ai-learning-path',
  'Claude Code': 'claude-code',
  Codex: 'codex',
  IDEA插件: 'idea-plugins',
  Harness: 'harness',
  Qoder: 'qoder',
  Skills: 'skills',
  RAG: 'rag',
  OpenClaw: 'openclaw',
  LLM: 'llm',
  面试篇: 'interview',
  AI工具: 'ai-tools',
  Token套餐: 'token-plans',
  其他: 'other',
  心得篇: 'fly',
  立志篇: 'li-zhi-pian',
  访谈篇: 'fang-tan-ji',
  人生篇: 'fu-lu',
  生存技巧篇: 'sheng-cun-ji-qiao',
};

const DIRECTORY_TITLES = {
  fly: '心得篇',
  'li-zhi-pian': '立志篇',
  'fang-tan-ji': '访谈篇',
  'fu-lu': '人生篇',
  'sheng-cun-ji-qiao': '生存技巧篇',
  xu: '序',
  'basic-extra-meal': 'Java 基础补充',
  'basic-grammar': 'Java 语法基础',
  download: '资源下载',
  git: 'Git',
  gongju: '工具',
  io: 'IO',
  jvm: 'JVM',
  kaiyuan: '开源项目',
  mybatis: 'MyBatis',
  mysql: 'MySQL',
  'nice-article': '好文转载',
  oo: '面向对象',
  overview: 'Java 概述',
  pdf: 'PDF 资料',
  springboot: 'Spring Boot',
  szjy: '知识库搭建',
  thread: '并发编程',
  xianliaolaoke: '闲聊',
  xuexiluxian: '学习路线',
  zhishixingqiu: '知识星球',
  'about-the-author': '关于作者',
  sidebar: '专栏归档',
  ai: 'AI 文章',
  itwanger: '二哥专栏',
  paicli: 'PaiCLI',
  qiuzhi: '求职',
  csnotes: 'CS 笔记',
  kusen: '酷森笔记',
  sanfene: '面渣逆袭',
  sjtu: '上交大生存手册',
};

const ARCHIVE_EXCLUDED = new Set([`${SITE_ROOT}/README.md`]);

function uniqueSlugFactory() {
  const used = new Set();
  return (base) => {
    let slug = base;
    let counter = 2;
    while (used.has(slug)) {
      slug = `${base}-${counter}`;
      counter += 1;
    }
    used.add(slug);
    return slug;
  };
}

function folderSlug(node, parentPrefix, nextSlug) {
  const cleanPrefix = node.prefix.replace(/^\/+|\/+$/g, '');
  const cleanParent = parentPrefix.replace(/^\/+|\/+$/g, '');
  let candidate = null;
  if (cleanPrefix && cleanPrefix !== cleanParent) {
    const last = cleanPrefix.split('/').pop();
    if (last && /^[a-z0-9-]+$/u.test(last)) candidate = last;
  }
  if (!candidate && GROUP_SLUGS[node.title]) candidate = GROUP_SLUGS[node.title];
  if (!candidate) {
    const stripped = node.title.replace(/^\d+(?:\.\d+)*[、.\s]*/u, '');
    candidate = slugSegment(stripped, 'group');
  }
  return nextSlug(candidate);
}

function isIndexFile(file) {
  return /(^|\/)(readme|index)\.mdx?$/iu.test(file);
}

function toBuilderNode(node, parentPrefix, nextSlug, titleForFile) {
  if (node.kind === 'page') {
    const base = slugFromFile(node.file);
    return {
      type: 'page',
      slug: nextSlug(base),
      file: node.file,
      ...(node.title ? { title: node.title } : titleForFile(node.file) ? { title: titleForFile(node.file) } : {}),
    };
  }

  let page = node.page
    ? {
        file: node.page.file,
        ...(node.page.title ? { title: node.page.title } : titleForFile(node.page.file) ? { title: titleForFile(node.page.file) } : {}),
      }
    : undefined;
  let rawChildren = node.children;
  // `"readme.md"` as the first child is the folder's index page in VuePress.
  if (!page && rawChildren.length > 0 && rawChildren[0].kind === 'page' && isIndexFile(rawChildren[0].file)) {
    const indexNode = rawChildren[0];
    page = {
      file: indexNode.file,
      ...(indexNode.title ? { title: indexNode.title } : titleForFile(indexNode.file) ? { title: titleForFile(indexNode.file) } : {}),
    };
    rawChildren = rawChildren.slice(1);
  }

  const childSlug = uniqueSlugFactory();
  const children = rawChildren.map((child) => toBuilderNode(child, node.prefix, childSlug, titleForFile));
  return {
    type: 'folder',
    slug: folderSlug(node, parentPrefix, nextSlug),
    title: node.title,
    page,
    children,
  };
}

function collectFiles(tree, output = new Set()) {
  for (const node of tree) {
    if (!node) continue;
    if (node.type === 'page') output.add(node.file);
    else {
      if (node.page?.file) output.add(node.page.file);
      collectFiles(node.children ?? [], output);
    }
  }
  return output;
}

export function createToBeBetterJavaerAdapter() {
  return {
    name: 'to-be-better-javaer',

    async generate({ source, repoRoot, commit }) {
      const builder = createBookBuilder({
        source,
        repoRoot,
        commit,
        siteRoot: SITE_ROOT,
        linkAliases: [
          { origin: 'https://javabetter.cn', extension: '.html' },
          { origin: 'https://www.javabetter.cn', extension: '.html' },
          { origin: 'http://javabetter.cn', extension: '.html' },
          { origin: 'https://tobebetterjavaer.com', extension: '.html' },
          { origin: 'http://tobebetterjavaer.com', extension: '.html' },
        ],
      });

      const titleCache = new Map();
      const titleForFile = (file) => {
        if (titleCache.has(file)) return titleCache.get(file);
        let title = null;
        try {
          const raw = fs.readFileSync(path.join(repoRoot, file), 'utf8');
          const { frontmatter, body } = splitFrontmatter(raw);
          const fm = parseFrontmatter(frontmatter);
          const heading = /^#{1,6}\s+(.+?)\s*#*\s*$/mu.exec(body)?.[1]?.replace(/\s+/g, ' ').trim();
          title = fm.shortTitle || fm.title || heading || null;
        } catch {
          title = null;
        }
        titleCache.set(file, title);
        return title;
      };

      const sidebarFile = path.join(repoRoot, SITE_ROOT, '.vuepress', 'sidebar.ts');
      const context = createSidebarContext(
        sidebarStubs({
          agentInterviewGroups: [{ text: 'AI Agent 面试题', link: '/ai/video/' }],
          agentInterviewMeta: {},
        }),
      );
      runSidebarModule(context, sidebarFile);
      const config = getDefaultExport(context);
      const resolve = (items, base) =>
        resolveSidebarItems(items, { base, files: builder.files, siteRoot: SITE_ROOT });

      const tree = [];

      // 1. Main sidebar groups (二、Java基础 … 十一、联系作者).
      const rootGroups = resolve(config['/'] ?? [], '/');
      for (const group of rootGroups) {
        const top = TOP_SECTIONS[group.title];
        if (!top || top.slug === 'preface') continue;
        const nextSlug = uniqueSlugFactory();
        const folder = {
          type: 'folder',
          slug: top.slug,
          title: top.title,
          page: group.page
            ? {
                file: group.page.file,
                ...(group.page.title ? { title: group.page.title } : titleForFile(group.page.file) ? { title: titleForFile(group.page.file) } : {}),
              }
            : undefined,
          children: group.children.map((child) => toBuilderNode(child, group.prefix, nextSlug, titleForFile)),
        };
        tree.push(folder);
      }

      const addSidebarSection = (key, slug, title, { indexFile = null, excludeFirst = false } = {}) => {
        if (!Array.isArray(config[key])) return null;
        const items = resolve(config[key], key);
        const nextSlug = uniqueSlugFactory();
        let page;
        if (indexFile && builder.files.has(indexFile)) {
          page = { file: indexFile, title: titleForFile(indexFile) ?? title };
        }
        let children = items.map((child) => toBuilderNode(child, key, nextSlug, titleForFile));
        if (excludeFirst) children = children.slice(1);
        if (!page && children.length === 0) return null;
        const folder = { type: 'folder', slug, title, page, children };
        tree.push(folder);
        return folder;
      };

      // 2. Dedicated sidebars from sidebar.ts.
      addSidebarSection('/xuexiluxian/', 'roadmap', '学习路线', { indexFile: `${SITE_ROOT}/xuexiluxian/readme.md` });
      addSidebarSection('/sidebar/sanfene/', 'sanfene', '面渣逆袭');
      const aiColumn = addSidebarSection('/sidebar/itwanger/ai/', 'ai-column', 'AI Agent 专栏', {
        indexFile: `${SITE_ROOT}/sidebar/itwanger/ai/README.md`,
      });
      addSidebarSection('/sidebar/itwanger/paicli/', 'paicli', 'PaiCLI 专栏');
      addSidebarSection('/zhishixingqiu/', 'zhishixingqiu', '知识星球', {
        indexFile: `${SITE_ROOT}/zhishixingqiu/readme.md`,
      });
      addSidebarSection('/nice-article/itmind/', 'itmind', 'ITmind 文章', {
        indexFile: `${SITE_ROOT}/nice-article/itmind/readme.md`,
      });
      addSidebarSection('/pdf/', 'pdf', 'PDF 下载', { indexFile: `${SITE_ROOT}/pdf/readme.md` });

      // 3. Directory-based sections: 上交大生存手册, 求职.
      const addDirectorySection = (directory, slug, title, indexFile = null) => {
        const treeResult = directoryTreeFromFiles({
          repoRoot,
          directory,
          titleOf: (name) => DIRECTORY_TITLES[name] ?? name,
          slugOf: (name) => slugSegment(name, 'section'),
          titleForFile,
          slugForFile: (file) => slugFromFile(file),
        });
        if (!treeResult.page && treeResult.children.length === 0) return;
        const page = treeResult.page
          ? {
              file: treeResult.page.file,
              title: titleForFile(treeResult.page.file) ?? title,
            }
          : indexFile && builder.files.has(indexFile)
            ? { file: indexFile, title: titleForFile(indexFile) ?? title }
            : undefined;
        tree.push({ type: 'folder', slug, title, page, children: treeResult.children });
      };
      addDirectorySection(`${SITE_ROOT}/sidebar/sjtu`, 'sjtu', '上交大生存手册', `${SITE_ROOT}/sidebar/sjtu/readme.md`);
      addDirectorySection(`${SITE_ROOT}/sidebar/itwanger/qiuzhi`, 'qiuzhi', '求职');

      // 4. Unlisted AI posts still belong in the AI 专栏.
      if (aiColumn) {
        const remaining = directoryTreeFromFiles({
          repoRoot,
          directory: `${SITE_ROOT}/sidebar/itwanger/ai`,
          titleOf: (name) => name,
          slugOf: (name) => slugSegment(name, 'section'),
          titleForFile,
          slugForFile: (file) => slugFromFile(file),
          excludeFile: (file) => file === `${SITE_ROOT}/sidebar/itwanger/ai/README.md`,
        });
        if (remaining.children.length > 0) {
          aiColumn.children.push({
            type: 'folder',
            slug: 'more-ai',
            title: '更多 AI 文章',
            children: remaining.children,
          });
        }
      }

      // 5. Everything else goes into the archive.
      const archive = directoryTreeFromFiles({
        repoRoot,
        directory: SITE_ROOT,
        titleOf: (name) => DIRECTORY_TITLES[name] ?? name,
        slugOf: (name) => slugSegment(name, 'section'),
        titleForFile,
        slugForFile: (file) => slugFromFile(file),
        excludeFile: (file) =>
          ARCHIVE_EXCLUDED.has(file) ||
          file.startsWith(`${SITE_ROOT}/sidebar/itwanger/ai/`) ||
          file.startsWith(`${SITE_ROOT}/sidebar/sjtu/`) ||
          file.startsWith(`${SITE_ROOT}/sidebar/itwanger/qiuzhi/`),
      });
      if (archive.page || archive.children.length > 0) {
        tree.push({
          type: 'folder',
          slug: 'more',
          title: '更多文章',
          page: archive.page
            ? { file: archive.page.file, title: titleForFile(archive.page.file) ?? '更多文章' }
            : undefined,
          children: archive.children,
        });
      }

      return builder.build({
        root: {
          file: `${SITE_ROOT}/home.md`,
          title: '二哥的 Java 进阶之路',
          description: source.description,
        },
        tree,
      });
    },
  };
}

export const _internals = {
  TOP_SECTIONS,
  GROUP_SLUGS,
  DIRECTORY_TITLES,
  folderSlug,
  toBuilderNode,
};
