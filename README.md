# Code Docs

开源编程教程站，线上地址 **[code.any1.tech](https://code.any1.tech)**。

与 [study-docs](https://github.com/ActiveInsighter/study-docs) / exam-docs 同一套视觉与静态发布方式：

- **Fumadocs + Next.js 16 + Tailwind CSS 4**，沿用 study-docs 的设计 token、思源/Inter 字体、Spacious 文档布局与首页风格；
- **纯静态 CDN 产物**：HTML、JS、CSS、Markdown 下载、搜索索引全部是静态文件，运行时不依赖任何云函数；
- 部署在 **Cloudflare Workers Static Assets**（Worker 名称 `code-docs`，自定义域名 `code.any1.tech`）；
- 同一份内容导出 **Android 端 Markdown**（`/android/docs/**.md`）与 **AI/下载用 Markdown**（`/docs/**.md`）；
- 内容来自上游开源教程仓库，**自动同步**，后续可以按同一套机制接入更多教程仓库。

当前同步的教程：

| 来源仓库 | 语言 | 内容 |
| --- | --- | --- |
| [shareAI-lab/learn-claude-code](https://github.com/shareAI-lab/learn-claude-code) | 中文 | 导读 + 17 章主线（`s01`–`s17`，Agent Loop → Goal Loop）与全部图示 |
| [javascript-tutorial/zh.javascript.info](https://github.com/javascript-tutorial/zh.javascript.info) | 中文 | 《现代 JavaScript 教程》9 个部分、174 篇文章、250 道练习题（含可折叠参考答案）与本地沙箱示例（`public/demos` 下 175 个文件） |
| [jackfrued/Python-100-Days](https://github.com/jackfrued/Python-100-Days) | 中文 | 骆昊的 Python 百日教程：Day01–100 九个阶段 + 16 篇番外篇 + 公开课 + 学习资源与更新日志，图示与附件本地化 |
| [Snailclimb/JavaGuide](https://github.com/Snailclimb/JavaGuide) | 中文 | 按上游 VuePress 侧栏整理 Java / Go / Python、面试准备、数据库、开发工具、框架、系统设计、分布式、高性能、高可用、AI 编程与 AI 应用开发等分区，另收录未列出的文章 |
| [itwanger/toBeBetterJavaer](https://github.com/itwanger/toBeBetterJavaer) | 中文 | 二哥的 Java 进阶之路：按上游侧栏整理 Java 基础 / 进阶、MySQL、Redis、计算机基础、AI Agent、求职面试、学习路线、面渣逆袭、AI 专栏、PaiCLI、知识星球、上交大生存手册，并完整覆盖 `docs/src` 下全部 Markdown |
| [changkun/modern-cpp-tutorial](https://github.com/changkun/modern-cpp-tutorial) | 中文 | 《现代 C++ 教程》中文版全 16 篇：序言、第 1–12 章（语言核心 / 标准库 / 按标准版本）与 3 个附录 |
| [datawhalechina/wonderful-sql](https://github.com/datawhalechina/wonderful-sql) | 中文 | Datawhale 的 SQL 入门课程：7 章主线（`ch00`–`ch06`）+ 课程材料（参考答案、附录、Navicat 下载、建表 SQL）+ 练习题 |
| [xcatliu/typescript-tutorial](https://github.com/xcatliu/typescript-tutorial) | 中文 | 《TypeScript 入门教程》5 个部分 32 篇：简介、基础、进阶、工程、感谢 |

站点默认入口：`/`（首页目录）→ `/docs/`（重定向到第一个启用的教程）→ `/docs/learn-claude-code/`。

---

## 架构

```text
sources.json                       教程源注册表（仓库、分支、adapter、标题、配色）
        │
        ▼
scripts/sync-content.mjs           同步入口：git ls-remote 取上游 commit → 下载 tarball → adapter
scripts/sync/
  adapters/learn-claude-code.mjs   学习 shareAI-lab/learn-claude-code：README-zh + sNN_*/README.zh.md + 图示
  adapters/javascript-info.mjs     现代 JavaScript 教程：9 部分 / 分类 / 文章 / 练习 / 沙箱示例 + Markdown 方言转换
  adapters/python-100-days.mjs     Python-100-Days：Day01–100 九个阶段 + 番外篇 + 公开课 + 根目录资料
  adapters/javaguide.mjs           JavaGuide：解析上游 VuePress 侧栏（sidebar/*.ts）还原分区、标题与顺序
  adapters/to-be-better-javaer.mjs 二哥的 Java 进阶之路：解析 sidebar.ts，并收录专栏目录与归档文章
  adapters/modern-cpp-tutorial.mjs 现代 C++ 教程：序言 / 语言核心 / 标准库 / 按标准版本 / 附录
  adapters/wonderful-sql.mjs       wonderful-sql：章节 / 课程材料 / 练习题，站内 GitHub 链接与附件本地化
  adapters/typescript-tutorial.mjs TypeScript 入门教程：简介 / 基础 / 进阶 / 工程 / 感谢
  adapters/generic-docs.mjs        通用教程仓库：README + docs 目录 Markdown + 图片
  book.mjs                         新适配器共用：Markdown → MDX 安全转换、链接/图片/附件重写、页面树与 meta.json 生成
  vuepress-sidebar.mjs             无依赖读取 VuePress / theme-hope 侧栏配置（vm 求值纯数据模块）
        │
        ├─► content/docs/<source-id>/…mdx 与各层 meta.json             （带 frontmatter，自动生成，勿手改）
        ├─► public/images/<source-id>/…                                 （只复制被引用的图片）
        ├─► public/demos/<source-id>/…                                  （javascript.info 的 .view 沙箱示例）
        ├─► public/files/<source-id>/…                                  （正文里引用的附件）
        └─► .sync/state.json                                            （已同步的上游 commit 与输出清单）
        │
        ▼
Fumadocs（lib/source.ts、app/docs、components/home）
  ├─ app/(home)            首页：杂志式 Hero + 教程库卡片（目录/章节从页面树与 sources.json 构建）
  ├─ app/docs/[[...slug]]  文档页（Spacious 布局、折叠侧栏、Mermaid、Callout、Tabs、Task/Solution、沙箱 iframe）
  │    └─ layout.tsx       按当前教程源裁剪页面树（lib/docs-tree.ts），避免每个页面的 RSC 载荷携带全部教程目录
  ├─ app/android/…         开发环境的 Android Markdown 动态路由
  ├─ app/doc-sources.json  阅读器目录清单（androidMarkdownVersion: 2）
  └─ lib/markdown-export   静态 Markdown / Android Markdown 渲染
        │
        ▼
npm run build:cloudflare-assets
  scripts/build-static-docs.mjs（隔离 stage 中的 next build output: export）
    ├─ .static-docs/                  HTML、JS、CSS、404.html、robots.txt、sitemap.xml
    ├─ .static-docs/search-index.json + search/  ZBSearch 分层索引（脚本生成）
    ├─ .static-docs/docs/**.md       静态 Markdown 下载
    ├─ .static-docs/android/docs/**.md  Android 端导出
    ├─ .static-docs/doc-sources.json + doc-versions.json
    └─ scripts/dedupe-static-rsc.mjs → _redirects（RSC 载荷去重）
  scripts/prepare-cloudflare-static-assets.mjs → _redirects / _headers / .assetsignore
        │
        ▼
wrangler deploy（Cloudflare Workers Static Assets，wrangler.jsonc）
        │
        ▼
https://code.any1.tech
```

### 同步规则（learn-claude-code adapter）

- `README-zh.md` → `content/docs/learn-claude-code/index.mdx`（导读）
- `sNN_*/README.zh.md` → `content/docs/learn-claude-code/sNN-*.mdx`，例如 `s01_agent_loop` → `/docs/learn-claude-code/s01-agent-loop`
- 章节 H1 拆成侧栏标题与副标题：`s08: Context Compact：上下文总会满…` → `title: s08: Context Compact`，`description: 上下文总会满…`
- 被引用的 `images/*.svg` → `public/images/learn-claude-code/<slug>/…`，Markdown 中改写为站内绝对路径
- 章节之间的相对链接（`../s02_tool_use/`、`./s01_agent_loop/`）→ 站内路由 `/docs/learn-claude-code/…`（**不带末尾斜杠**，方便 Android 阅读器把 `/docs/x` 映射到 `/android/docs/x.md`）
- 其余相对链接（`code.py`、`agents/`、英文/日文 README）→ 固定到已同步 commit 的 GitHub 链接，内容不会漂移
- HTML 注释（例如上游的 `translation-sync` 标记）会被移除，避免 MDX 解析失败
- 页面 frontmatter 记录 `upstream`（上游原文链接），文档页的 Open 菜单指向它


### 同步规则（javascript-info adapter）

- 上游目录结构：`1-js/<分类>/<文章>/article.md`、`2-ui/<分类>/<文章>/article.md`，`3-frames-and-windows`…`9-regular-expressions` 直接在部分目录下挂文章；
- 输出为嵌套页面树 `content/docs/javascript-info/<部分>/<分类?>/<文章>.mdx`，每层都有 `meta.json`（部分/分类索引页、默认折叠），侧栏顺序与上游一致：
  - 部分：`js`、`ui`、`frames-and-windows`、`binary`、`network`、`data-storage`、`animation`、`web-components`、`regular-expressions`
  - 例：`1-js/02-first-steps/01-hello-world/article.md` → `/docs/javascript-info/js/first-steps/hello-world`
  - 根 `index.mdx` 由 adapter 生成：仓库说明 + 9 个部分的目录与文章数
- Markdown 方言转换：
  - ` ```smart ` / ` ```warn `（可带 `header="…"`）→ `<Callout type="info|warning" title="…">`；` ```compare ` → 两个 Callout（成功/警告，取 `plus` / `minus` 或 `title-plus` / `title-minus`）；` ```quote author="…" ` → 引用块 + 署名；` ```online ` / ` ```offline `（原站播放按钮提示）丢弃
  - 普通代码块：`js run`、`html run untrusted height=…` 等只保留语言；`*!*` / `*/!*` 高亮标记移除；列表里的缩进代码块原位保留
  - 链接：`<info:slug>` / `[文字](info:slug)` → 对应文章站内路由（找不到时回退 `zh.javascript.info`）；`[文字](mdn:js/Array)` → MDN 中文文档；根路径链接（如 `/ui`）→ 站内文章或 `zh.javascript.info`；相对文章链接 `../02-other/article.md` → 站内路由；`sandbox:` 链接只保留文字
  - 原始 HTML：`<a>` / `<img>` 转 Markdown（`data:` 图片保留为 JSX `<img>` 避免 remark-image 解析失败）；保留无属性的行内标签 `<code> <sup> <sub> <b> <i> <u> <br /> <kbd>` 等；容器标签（`span/div/p/ul/li/table/…`）剥离或转为 Markdown 表格；`<script>`、树形控件 `<div class="domtree">` 等交互挂件丢弃
  - MDX 安全：正文 `{` / `}` 转实体；不安全的 `<` 转 `&lt;`；HTML 注释移除；frontmatter 中的大括号替换为全角
  - 指令：`[iframe src="X" height=…]`、`[demo]` / `[demo src=…]` → 复制 `.view` 示例目录到 `public/demos/javascript-info/<文章路径>/<示例>/` 并渲染沙箱 iframe（`sandbox="allow-scripts allow-forms allow-modals allow-popups allow-same-origin"`；需要 `allow-same-origin` 才能让示例页里的相对路径资源、ES Module 与 `fetch` 正常工作）；`[codetabs]` → iframe + `<Tabs>` 源码；`[html src]` / `[js src]` → 读取文件并渲染代码块；`[edit]` / `[recent]` / `[old]` / `[cut]` 丢弃
  - 练习：文章目录下的 `task.md` + `solution.md` 合并到文章末尾 `## 练习`，分别输出 `<Task title="…" importance={1-5}>` 与原生 `<details>` 的 `<Solution>`（`components/mdx/tutorial-task.tsx`）
- 文章 `description` 取「部分 · 分类 · 标题」，避免与正文首段重复。

### 同步规则（Markdown 教程适配器：`book.mjs`）

Python-100-Days、JavaGuide、二哥的 Java 进阶之路、现代 C++ 教程、wonderful-sql、TypeScript 入门教程共用 `scripts/sync/book.mjs`：

- **页面树**：adapter 声明「文件夹 → 页面」树，`createBookBuilder` 统一生成 `content/docs/<id>/<slug>.mdx` 与每一层 `meta.json`（根 `root: true`、`pages[0]` 为 `index`、`defaultOpen: false`），slug 只使用小写 ASCII 字母 / 数字 / 连字符；
- **VuePress 侧栏**：JavaGuide / 二哥两个仓库的 `sidebar*.ts` 由 `vuepress-sidebar.mjs` 在 `vm` 中求值（只替换 import/export 与类型标注），因此分区标题、嵌套分组与页面顺序与上游一致；分组目录下的 `README.md` / 首个 `readme.md` 提升为文件夹索引页；
- **Markdown → MDX**：
  - 围栏代码块（含列表缩进内与引用块内的代码块）只保留并规范化语言名（`JavaScript` → `js`、`hive`/`mysql` → `sql`、未知语言 → `text`），正文原样保留；上游列表内未闭合的围栏遇到顶级标题会自动结束；
  - HTML 注释、`<script>` / `<style>` 块丢弃；`<img>` / `<a>` 转 Markdown 图片与链接；HTML 表格转 Markdown 表格；`<br>` / `<hr>` / 安全行内标签规范化；自定义元素与媒体容器标签剥离；
  - `::: tip|warning|danger` → `<Callout>`，`::: details` → 原生 `<details>`，`::: code-tabs` + `@tab` → `<Tabs items={…}>` + `<Tab>`，`::: center` 等仅保留内容；
  - 引用块递归转换；`$$ … $$` 数学块与行内 `$…$`、行内代码保持原样；正文里的 `{` `}` 与 `<` 转为实体；CommonMark 自动链接 `<https://…>` 转普通链接；GitHub emoji 短代码（`:white_check_mark:` 等）转 Unicode；`[TOC]` 丢弃；
- **链接与资源**：
  - 指向已同步 Markdown 的相对链接（含 `#anchor`）、站内绝对路径、同仓库 GitHub `blob/tree` 链接、以及 JavaGuide / 二哥原站域名链接（`https://javaguide.cn/...html`、`https://javabetter.cn/...html` 等）→ 站内路由 `/docs/<id>/…`；
  - 找不到的链接会尝试同目录大小写不敏感匹配、同名文件唯一匹配；裸域名（如 `example.com`）补全为 `https://`；上游指向已同步仓库但未收录的附件（如 SQL 建表脚本）复制到 `public/files/<id>/…`；
  - 被引用的图片复制到 `public/images/<id>/…`，小于 12 MiB 的其他附件复制到 `public/files/<id>/…`，目录与未同步文件固定到已同步 commit 的 GitHub 链接；文件名统一转为 ASCII slug（中文文件名使用确定性哈希后缀）；
- **上游适配要点**：
  - Python-100-Days：9 个 `Day*` 目录各为一个侧栏分组，页面 slug 取章节编号（`01`、`62-1`、`62-2`…）；`番外篇`、`公开课`（按内容去重）与根目录的 `Python学习资源汇总.md` / `更新日志.md` 作为补充页面；章节 H2 标题剥离后其余标题提升一级；
  - JavaGuide：组合 `/java/`（Java / Go / Python）、`/` 与其余导航分区，共 22 个顶层分区，未在侧栏出现的文章归入「更多文章」；`docs/.vuepress/public` 作为站点静态目录；
  - 二哥的 Java 进阶之路：`/` 主侧栏 + 学习路线、面渣逆袭、AI 专栏、PaiCLI、知识星球、ITmind、PDF 下载等独立侧栏 + 上交大生存手册 / 求职目录树，未列出的 AI 文章并入「AI Agent 专栏 → 更多 AI 文章」，其余遗留文章归入「更多文章」，`docs/src` 下全部 Markdown 都有对应页面；
  - 现代 C++ 教程：`toc.md` 作为导读，章节按原书三大部分与附录分组，`[TOC]` 标记丢弃，`assets/figures` 图片本地化；
  - wonderful-sql：`ch00`–`ch06` 为章节，`materials` 为课程材料（`readme.md` 为分组索引），`practice` 为练习题；README 中指向 GitHub blob 的章节锚点链接改写为站内路由；
  - TypeScript 入门教程：五个部分各自以 `README.md` 为索引页，`introduction/why-typescript.md` 补入简介部分。

同步脚本是幂等的：`.sync/state.json` 中记录的 commit 与上游一致时直接跳过，不产生提交流水。

---

## 本地开发

要求 Node.js ≥ 22.12（CI 使用 Node 22）。

```bash
npm install                 # 也会执行 postinstall（fumadocs-mdx 生成 .source）
npm run dev                 # 先构建本地搜索索引，再启动 Next 开发服务器
```

打开 `http://localhost:3000`。

常用命令：

| 命令 | 作用 |
| --- | --- |
| `npm run sync` | 同步 `sources.json` 里所有启用的教程源 |
| `npm run sync -- --source learn-claude-code --force` | 只同步指定源 / 强制重同步 |
| `npm run sync:check` | 只读检查：上游有新 commit 而本地未同步时退出码 1 |
| `npm test` | Vitest：同步转换、Markdown 导出、Cloudflare 重写、已同步内容完整性 |
| `npm run typecheck` | `next typegen && tsc --noEmit` |
| `npm run build` | 常规 Next 构建（开发排查用） |
| `npm run build:static-docs` | 生成 `.static-docs/` 完整静态包（含搜索、Markdown、Android） |
| `npm run build:cloudflare-assets` | 上面 + 生成 `_redirects` / `_headers` / `.assetsignore` |

> 当前快照：8 套教程、1,814 个文档页面（Learn Claude Code 18 + JavaScript 教程 204 + Python-100-Days 125 + JavaGuide 482 + 二哥的 Java 进阶之路 922 + 现代 C++ 教程 17 + wonderful-sql 14 + TypeScript 入门教程 32），静态包约 890 MiB / 12,531 个文件（生成 Cloudflare 控制文件前），最大单文件约 6.8 MiB（均在 Cloudflare Workers Static Assets 的 20,000 文件 / 25 MiB 单文件限制内）。

> 完整静态构建比较吃内存（`run-static-docs-build.mjs` 设置 4 GiB 堆），CI 由 GitHub Actions 负责；本机只在需要验证或首次上线时运行。

### 搜索

与 study-docs 相同，使用 Fumadocs ZBSearch 的**分层静态索引**：

- `/search-index.json`：每个顶层教程的 Bloom 摘要 + 内容寻址的路由文件；
- `/search/router-<category>-<hash>.json`：指向 `core`（标题/小节）与 `body`（全文）shard；
- 浏览器用 `components/search-dialog.tsx` 在本地按需拉取并打分，不依赖搜索服务。

索引由 `scripts/build-search-index.mjs`（`zbsearch-index.mjs`、`search-manifest.mjs`、`canonicalize-zbsearch.mjs`）生成，文件名带内容哈希，未变化的内容在多次部署间保持稳定缓存。

### Markdown 与 Android 导出

| 路径 | 内容 |
| --- | --- |
| `/doc-sources.json` | 按侧栏顺序列出教程模块、目录与文章 URL（`androidMarkdownVersion: 2`） |
| `/android/docs/<path>.md` | Android 阅读器使用的 Markdown：单个 `# 标题`、普通 Markdown、`:::type title` 容器 |
| `/docs/<path>.md` | 站点同路径的 Markdown 下载；图片为绝对 URL，开头为 `# 标题 (页面 URL)` |
| `/doc-versions.json` | 版本清单：`androidMarkdownVersion`、`doc-sources.json` 哈希、每篇 Android Markdown 的 SHA-256 |
| `/llms.txt` | 供 AI / 纯文本阅读的文档目录索引 |

客户端约定与 study-docs 一致：文章 URL `/docs/x` 对应 `/android/docs/x.md`；Android Markdown 里的站内链接写作 `/docs/x`，由阅读器自行映射。

---

## 自动同步（GitHub Actions）

`.github/workflows/sync-content.yml`：

- **定时**：每 6 小时（`cron: '17 */6 * * *'`）检查上游；
- **手动**：Actions → *Sync tutorial content* → Run workflow，可填 `source`、勾选 `force`；
- **当 `sources.json` / 同步脚本变更推送到 main** 时也会运行。

流程：`node scripts/sync-content.mjs` → 有变化则提交 `content/`、`public/images/`、`.sync/` 到 `main` → 用 `gh workflow run deploy-cloudflare.yml --ref main` 触发部署（`GITHUB_TOKEN` 产生的 push 不会再触发其他 workflow，所以需要显式触发）。

## 部署（Cloudflare）

`.github/workflows/deploy-cloudflare.yml` 在 push 到 `main`、PR 以及手动触发时运行：

1. 四个分片按 URL 排序后交错导出页面，分片 0 同时生成全站 Markdown 和 Android 文件。目录在静态构建中打包为共享模块。
2. 独立任务执行 `npm test`、`npm run typecheck` 和搜索索引生成。所有任务通过后合并，检查同路径资源一致性及页面覆盖。
3. 校验 Android 导出、静态资源引用、Cloudflare 文件数量/单文件大小限制；
4. 若仓库已配置 Secrets 则用 `cloudflare/wrangler-action` 执行 `wrangler deploy` 并验证线上路由；
5. 未配置 Secrets 时只构建、不部署，并在 Actions 日志与 Summary 中提示。

**需要在 GitHub 仓库 `Settings → Secrets and variables → Actions` 添加的 Secrets：**

| Secret | 说明 |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | Cloudflare API Token，权限至少包含当前账号的 *Workers Scripts: Edit*（以及绑定自定义域名所需的 *Workers Routes: Edit* / Zone 读取） |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare Account ID |

`wrangler.jsonc` 已固定：

- Worker 名称 `code-docs`
- 自定义域名路由 `code.any1.tech`（`custom_domain: true`，Cloudflare 会自动创建 DNS 记录与证书）
- 静态资源目录 `./.static-docs`，`not_found_handling: 404-page`，`html_handling: auto-trailing-slash`

在 `perf/static-docs` 分支手动勾选 `preview` 可发布到独立 Worker。缺少仓库凭据时下载 `validated-preview`，在空目录运行 `tar --zstd -xf preview.tar.zst` 和 `wrangler deploy --config wrangler.preview.json`。预览配置不绑定正式域名。

本机已登录 wrangler 时也可以直接部署：

```bash
npm run build:cloudflare-assets
wrangler deploy --config wrangler.jsonc
```

---

## 接入更多开源教程仓库

1. 在 `sources.json` 的 `sources` 数组里加一项（`id` 只用小写字母、数字、连字符）：

   ```json
   {
     "id": "some-tutorial",
     "title": "Some Tutorial",
     "description": "显示在首页与侧栏的简介。",
     "tone": "blue",
     "repo": "owner/some-tutorial",
     "ref": "main",
     "adapter": "generic-docs",
     "language": "zh",
     "enabled": true,
     "options": {
       "intro": "README.zh.md",
       "docsDir": "docs/zh"
     }
   }
   ```

2. 本地运行 `npm run sync`：自动生成 `content/docs/some-tutorial/*.mdx`、复制图片，并更新 `content/docs/meta.json`。
3. `npm test && npm run dev` 预览；提交并推送后，同步/部署 workflow 接管后续更新。

`adapter` 可选：

- `learn-claude-code`：`shareAI-lab/learn-claude-code` 的专用映射（`sNN_*` 目录 + `README.zh.md` + `images/`，中文 17 章主线）；
- `javascript-info`：`javascript-tutorial/zh.javascript.info` 的专用映射（9 个部分 / 分类 / 文章 / 练习 / `.view` 示例，完整转换其扩展 Markdown 语法）；
- `python-100-days` / `javaguide` / `to-be-better-javaer` / `modern-cpp-tutorial` / `wonderful-sql` / `typescript-tutorial`：基于 `book.mjs` 的专用映射，分别对应 `sources.json` 中同名仓库（详见上文「同步规则」）；
- `generic-docs`：通用仓库映射，读取 `options.intro`（导读）与 `options.docsDir` 下的 `.md/.mdx`（每个文件一篇，标题取 H1 / frontmatter `title`，摘要取 frontmatter `description` 或首段正文；支持 `include` / `exclude` 正则）。

适配器返回值可以是嵌套页面（`slug` 形如 `js/first-steps/hello-world`、`js/index`），并通过 `metas: [{ path: 'js', meta: {…} }]` 提供每一层文件夹的 `meta.json`；省略 `metas` 时沿用扁平结构。

新增的教程会自动获得：首页目录卡片、独立侧栏 tab、`/docs/<id>/…` 路由、`/docs/<id>/…md`、`/android/docs/<id>/…md`、`/doc-sources.json` 条目、`/llms.txt` 条目与 ZBSearch 索引。更多细节见 [docs/adding-sources.md](docs/adding-sources.md)。

---

## 目录结构

```text
app/                        Next.js App Router：首页 (home)、docs、android、doc-sources.json、llms.txt、robots、sitemap
components/                 首页（code-home）、搜索（search-dialog）、MDX 组件（callout / tabs / mermaid / tutorial-task）
content/docs/               同步生成的内容：<source-id>/…mdx 与各层 meta.json、根 meta.json
lib/                        site-config / source / layout.shared / markdown-export / llms-index / home 数据
public/images/<source-id>/  同步的图片
public/demos/<source-id>/   同步的沙箱示例（.view 目录）
public/files/<source-id>/   正文引用的附件
scripts/sync-content.mjs    同步入口；scripts/sync/ 为 adapter 与 Markdown 改写工具
scripts/build-static-docs.mjs 等  静态导出、搜索索引、RSC 去重、Cloudflare 资源准备
sources.json                教程源注册表
.sync/state.json            上次同步的 upstream commit / 内容哈希 / 输出文件
tests/                      Vitest 测试
wrangler.jsonc              Cloudflare Worker 配置
```

## 说明

- `content/docs/<source-id>/` 与 `public/images/<source-id>/` 是同步产物，不要手改；要修正内容请改上游仓库或对应 adapter 后重新 `npm run sync`。
- 站点 origin 默认 `https://code.any1.tech`，可用环境变量 `NEXT_PUBLIC_SITE_URL` 覆盖（sitemap、llms.txt、静态 Markdown 图片绝对地址会随之变化）。
- 首页（`components/home/code-home.tsx` + `code-home.module.css`）由 `sources.json` 与页面树实时生成：带章节的扁平教程显示章节网格，带多级文件夹的教程显示「部分」网格；新增教程无需改首页代码。
- 上游仓库的许可证与版权归原作者所有；本站仅做教程内容的整理与展示。
