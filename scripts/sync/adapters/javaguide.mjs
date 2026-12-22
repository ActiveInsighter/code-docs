/**
 * Adapter for Snailclimb/JavaGuide.
 *
 * JavaGuide keeps its reading order in `docs/.vuepress/sidebar/*.ts`. The
 * adapter evaluates those data modules (see vuepress-sidebar.mjs) so the site
 * mirrors the official sidebar: section titles, grouping and page order.
 *
 *   docs/home.md                used as the site intro
 *   docs/<section>/…            pages, grouped by the upstream sidebar
 *   docs/.vuepress/public/…     static assets referenced from content
 *   docs/images/…               local figures referenced from pages
 *
 * Pages not listed in the upstream sidebar (a few README indexes and unlisted
 * articles) are collected under a final「更多文章」archive folder so nothing is
 * lost. Local images are copied; most images are hosted on oss.javaguide.cn.
 */
import path from 'node:path';
import {
  createBookBuilder,
  slugFromFile,
  slugSegment,
} from '../book.mjs';
import {
  createSidebarContext,
  directoryTreeFromFiles,
  getDefaultExport,
  resolveSidebarItems,
  runSidebarModule,
  sidebarStubs,
} from '../vuepress-sidebar.mjs';

const SIDEBAR_MODULES = [
  'about-the-author.ts',
  'ai.ts',
  'ai-coding.ts',
  'books.ts',
  'cs-basics.ts',
  'full-stack.ts',
  'go.ts',
  'high-quality-technical-articles.ts',
  'java.ts',
  'open-source-project.ts',
  'python.ts',
  'roadmap.ts',
  'zhuanlan.ts',
  'languages.ts',
  'index.ts',
];

const GROUP_SLUGS = {
  重要知识点: 'important',
  源码分析: 'source-code',
  基础: 'basics',
  进阶: 'advanced',
  面试题: 'interview-questions',
  入门总览: 'overview',
  大模型基础: 'llm-basics',
  'AI Agent': 'agent',
  RAG: 'rag',
  'Java AI 框架': 'java-frameworks',
  'AI 系统设计': 'system-design',
  项目介绍: 'project-intro',
  '面试准备（必看）': 'interview-preparation',
  数据库: 'database',
  开发工具: 'tools',
  常用框架: 'frameworks',
  系统设计: 'system-design',
  分布式: 'distributed',
  高性能: 'high-performance',
  高可用: 'high-availability',
  个人经历: 'experience',
  杂谈: 'essays',
  实战项目: 'projects',
  面试资料: 'interview-materials',
  学习路线: 'roadmap',
  练级攻略: 'leveling',
  个人经历分享: 'experience',
  程序员: 'programmer',
  工作: 'work',
  面试: 'interview',
  校园招聘: 'campus',
  技术书籍: 'books',
  数据库基础: 'basics',
  MySQL: 'mysql',
  Redis: 'redis',
  Elasticsearch: 'elasticsearch',
  MongoDB: 'mongodb',
  Maven: 'maven',
  Gradle: 'gradle',
  Git: 'git',
  Docker: 'docker',
  'Spring&Spring Boot': 'spring',
  基础知识: 'basics',
  认证授权: 'security',
  数据安全: 'data-security',
  '理论&算法&协议': 'protocol',
  API网关: 'api-gateway',
  分布式ID: 'distributed-id',
  分布式锁: 'distributed-lock',
  分布式事务: 'distributed-transaction',
  分布式配置中心: 'config-center',
  RPC: 'rpc',
  ZooKeeper: 'zookeeper',
  CDN: 'cdn',
  负载均衡: 'load-balancing',
  数据库优化: 'database-optimization',
  消息队列: 'message-queue',
};

const SECTION_TITLES = {
  'ai-coding': 'AI 编程',
  ai: 'AI 应用开发',
  'cs-basics': '计算机基础',
  'full-stack': '全栈开发',
  roadmap: '学习路线',
  'open-source-project': '开源项目',
  books: '技术书籍',
  'about-the-author': '程序人生',
  'high-quality-technical-articles': '优质技术文章',
  zhuanlan: '专栏',
  'interview-preparation': '面试准备',
  database: '数据库',
  tools: '开发工具',
  frameworks: '常用框架',
  'system-design': '系统设计',
  'distributed-system': '分布式',
  'high-performance': '高性能',
  'high-availability': '高可用',
  'project-intro': '项目介绍',
};

// Top-level order: languages, CS basics, backend interview stack, AI, more.
const TOP_ORDER = [
  'java',
  'go',
  'python',
  'cs-basics',
  'interview-preparation',
  'database',
  'tools',
  'frameworks',
  'system-design',
  'distributed-system',
  'high-performance',
  'high-availability',
  'ai',
  'ai-coding',
  'full-stack',
  'roadmap',
  'open-source-project',
  'books',
  'about-the-author',
  'high-quality-technical-articles',
  'zhuanlan',
  'project-intro',
];

const PAGE_SLUG_OVERRIDES = {
  'docs/system-design/J2EE基础知识.md': 'j2ee-basics',
};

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
  if (!candidate) candidate = slugSegment(node.title, 'group');
  return nextSlug(candidate);
}

function toBuilderNode(node, parentPrefix, nextSlug) {
  if (node.kind === 'page') {
    const base = PAGE_SLUG_OVERRIDES[node.file] ?? slugFromFile(node.file);
    return {
      type: 'page',
      slug: nextSlug(base),
      file: node.file,
      ...(node.title ? { title: node.title } : {}),
    };
  }
  let page = node.page
    ? {
        file: node.page.file,
        ...(node.page.title ? { title: node.page.title } : {}),
      }
    : undefined;
  let rawChildren = node.children;
  // A leading README page inside a group is the folder's index page.
  if (!page && rawChildren.length > 0 && rawChildren[0].kind === 'page' && /(^|\/)(readme|index)\.mdx?$/iu.test(rawChildren[0].file)) {
    const indexNode = rawChildren[0];
    page = { file: indexNode.file, ...(indexNode.title ? { title: indexNode.title } : {}) };
    rawChildren = rawChildren.slice(1);
  }
  const children = rawChildren
    .map((child) => toBuilderNode(child, node.prefix, uniqueSlugFactory()))
    .filter(Boolean);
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
    if (node.type === 'page') output.add(node.file);
    else {
      if (node.page?.file) output.add(node.page.file);
      collectFiles(node.children ?? [], output);
    }
  }
  return output;
}

function sectionFolder(slug, items, builder) {
  const readme = `docs/${slug}/README.md`;
  const page = builder.files.has(readme)
    ? { file: readme, title: SECTION_TITLES[slug] ?? slug }
    : undefined;
  const nextSlug = uniqueSlugFactory();
  const children = items.map((item) => toBuilderNode(item, '/', nextSlug));
  return { type: 'folder', slug, title: SECTION_TITLES[slug] ?? slug, page, children };
}

export function createJavaGuideAdapter() {
  return {
    name: 'javaguide',

    async generate({ source, repoRoot, commit }) {
      const builder = createBookBuilder({
        source,
        repoRoot,
        commit,
        siteRoot: 'docs',
        publicDirs: ['docs/.vuepress/public'],
        linkAliases: [
          { origin: 'https://javaguide.cn', extension: '.html' },
          { origin: 'https://www.javaguide.cn', extension: '.html' },
        ],
      });

      const sidebarDirectory = path.join(repoRoot, 'docs', '.vuepress', 'sidebar');
      const context = createSidebarContext(sidebarStubs());
      for (const moduleFile of SIDEBAR_MODULES) {
        runSidebarModule(context, path.join(sidebarDirectory, moduleFile));
      }
      const config = getDefaultExport(context);
      const resolve = (items, base) =>
        resolveSidebarItems(items, { base, files: builder.files, siteRoot: 'docs' });

      const sections = new Map();

      const isIndexFile = (file) => /(^|\/)(readme|index)\.mdx?$/iu.test(file);
      const folderFromResolved = (node, slug, title) => {
        let page = node.page
          ? { file: node.page.file, title: node.page.title ?? title }
          : undefined;
        let rawChildren = node.children;
        if (!page && rawChildren.length > 0 && rawChildren[0].kind === 'page' && isIndexFile(rawChildren[0].file)) {
          page = { file: rawChildren[0].file, ...(rawChildren[0].title ? { title: rawChildren[0].title } : {}) };
          rawChildren = rawChildren.slice(1);
        }
        const nextSlug = uniqueSlugFactory();
        return {
          type: 'folder',
          slug,
          title,
          page,
          children: rawChildren.map((child) => toBuilderNode(child, node.prefix, nextSlug)),
        };
      };

      // /java/ holds three language groups (Java, Go, Python) — one section each.
      const languages = resolve(config['/java/'] ?? [], '/java/');
      for (const language of languages) {
        const slug = language.prefix.replace(/^\/+|\/+$/g, '').split('/').pop();
        if (!slug || !/^[a-z0-9-]+$/u.test(slug)) continue;
        sections.set(slug, folderFromResolved(language, slug, language.title));
      }

      // The root "/" sidebar groups become top-level sections.
      for (const group of resolve(config['/'] ?? [], '/')) {
        const slug = GROUP_SLUGS[group.title] ?? folderSlug(group, '/', uniqueSlugFactory());
        sections.set(slug, folderFromResolved(group, slug, group.title));
      }

      // Remaining navbar sections (AI, CS basics, roadmap, books …).
      for (const [key, slug] of [
        ['/cs-basics/', 'cs-basics'],
        ['/ai/', 'ai'],
        ['/ai-coding/', 'ai-coding'],
        ['/full-stack/', 'full-stack'],
        ['/roadmap/', 'roadmap'],
        ['/open-source-project/', 'open-source-project'],
        ['/books/', 'books'],
        ['/about-the-author/', 'about-the-author'],
        ['/high-quality-technical-articles/', 'high-quality-technical-articles'],
        ['/zhuanlan/', 'zhuanlan'],
      ]) {
        if (sections.has(slug) || !Array.isArray(config[key])) continue;
        const items = resolve(config[key], key);
        sections.set(slug, sectionFolder(slug, items, builder));
      }

      const tree = [];
      for (const slug of TOP_ORDER) {
        const section = sections.get(slug);
        if (section) tree.push(section);
      }

      // Anything not referenced by the upstream sidebar goes into an archive.
      const used = collectFiles(tree);
      used.add('docs/home.md');
      const archive = directoryTreeFromFiles({
        repoRoot,
        directory: 'docs',
        excludeFile: (file) =>
          used.has(file) ||
          file === 'docs/README.md' ||
          file === 'docs/ai/TODO.md' ||
          file.startsWith('docs/snippets/'),
        titleOf: (name) => SECTION_TITLES[name] ?? name,
        slugOf: (name) => slugSegment(name, 'section'),
        titleForFile: () => null,
        slugForFile: (file) => PAGE_SLUG_OVERRIDES[file] ?? slugFromFile(file),
      });
      if (archive.page || archive.children.length > 0) {
        tree.push({
          type: 'folder',
          slug: 'more',
          title: '更多文章',
          page: archive.page ? { file: archive.page.file, title: '更多文章' } : undefined,
          children: archive.children,
        });
      }

      return builder.build({
        root: {
          file: 'docs/home.md',
          title: 'JavaGuide：Java 面试 & 后端通用知识体系',
          description: source.description,
        },
        tree,
      });
    },
  };
}

export const _internals = {
  SIDEBAR_MODULES,
  GROUP_SLUGS,
  SECTION_TITLES,
  TOP_ORDER,
  PAGE_SLUG_OVERRIDES,
};
