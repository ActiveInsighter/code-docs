# 接入新的开源教程仓库

所有教程源都登记在仓库根目录的 `sources.json`：

```json
{
  "version": 1,
  "sources": [
    {
      "id": "some-tutorial",
      "title": "Some Tutorial",
      "description": "首页卡片与侧栏顶部显示的简介。",
      "tone": "blue",
      "repo": "owner/some-tutorial",
      "ref": "main",
      "adapter": "generic-docs",
      "language": "zh",
      "enabled": true,
      "options": {}
    }
  ]
}
```

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `id` | 是 | 小写字母、数字、连字符；决定路由 `/docs/<id>/…` 与图片目录 `public/images/<id>/` |
| `title` / `description` | 是 | 首页卡片、侧栏 root tab、`meta.json` 的标题与简介 |
| `tone` | 否 | 首页配色：`orange` / `blue` / `green` / `violet` / `pink` / `yellow` |
| `repo` | 是 | `owner/name` |
| `ref` | 是 | 分支名、tag 或 commit（默认 `main`） |
| `adapter` | 是 | `generic-docs`、`learn-claude-code`、`javascript-info` 或基于 `book.mjs` 的专用 adapter（`python-100-days`、`javaguide`、`to-be-better-javaer`、`modern-cpp-tutorial`、`wonderful-sql`、`typescript-tutorial`） |
| `language` | 否 | 仅说明用途，供后续扩展多语言 |
| `enabled` | 否 | `false` 时不同步、不展示；状态文件中的旧输出会在下次同步时清理 |
| `options` | 否 | 传给 adapter 的参数 |

## generic-docs adapter

适合「README + docs 目录 Markdown」结构的教程仓库。例如：

```json
{
  "id": "some-tutorial",
  "title": "Some Tutorial",
  "description": "一套从零开始的教程。",
  "tone": "green",
  "repo": "owner/some-tutorial",
  "ref": "main",
  "adapter": "generic-docs",
  "language": "zh",
  "enabled": true,
  "options": {
    "intro": "README.zh.md",
    "docsDir": "docs/zh",
    "include": "\\.mdx?$",
    "exclude": "(^|/)README\\."
  }
}
```

行为：

- `intro` 存在时同步为 `index.mdx`（侧栏固定在最前，标题为「导读：<title>」）；
- `docsDir` 下匹配 `include` 且不匹配 `exclude` 的每个 `.md/.mdx` 变成一篇：slug 为相对路径按 `/` 分段 slugify 后用 `--` 连接；
- 标题取 frontmatter `title` 或首个 H1；摘要取 frontmatter `description` 或正文首个有效段落；正文会去掉首个 H1，其余标题整体降一级（`##` → `###`），避免与页面标题冲突；
- 图片等资源复制到 `public/images/<id>/<repo 路径 slug>/…`；
- 相对链接：指向已同步文档（`docs/zh/x.md`、`x.md`、`x/README.md`、`x/index.md` 等写法）→ `/docs/<id>/<slug>`；指向存在的图片/PDF → 站内图片路径；指向目录/其他文件 → 固定到上游 commit 的 GitHub `tree` / `blob` 链接；
- 示例见 `tests/sync-content.test.ts`。

> 若上游用 MDX 组件（Callout、Tabs、Mermaid 等），站点已全局注册 `Callout`、`Tabs/Tab`、`Tabs`（fumadocs tab list/trigger/content）、`CodeBlockTabs`、`Accordion`、`Files`、`Steps`、`TypeTable`、`Mermaid`；` ```mermaid ` 代码块会自动渲染成图。其他自定义组件需要在 `components/mdx.tsx` 注册后才能使用。

## learn-claude-code adapter

针对 `shareAI-lab/learn-claude-code` 的专用映射，`options` 默认值：

```json
{
  "intro": "README-zh.md",
  "chapterDirPattern": "^s\\d{2}_",
  "chapterReadme": "README.zh.md"
}
```

- 每个匹配 `chapterDirPattern` 且包含 `chapterReadme` 的目录是一章，slug 为目录名以 `-` 连接（`s01_agent_loop` → `s01-agent-loop`）；
- 标题/副标题从 `# sNN: Name — 副标题` 或 `# sNN: Name：副标题` 拆分；
- 被引用的 `images/**` 复制到 `public/images/<id>/<chapter-slug>/<file>`（非章节图片放 `shared/`）；
- 章节互链（`../s02_tool_use/`、`./s01_agent_loop/`）→ `/docs/<id>/<slug>`；`README.zh.md` 视作本章；`README.md` / `README.ja.md` / `code.py` / `agents/` 等未同步文件 → 固定 commit 的 GitHub 链接；
- 上游如果调整目录结构，优先改 adapter 或新增 adapter，而不是手改 `content/docs/`。

## javascript-info adapter

针对 `javascript-tutorial/zh.javascript.info` 的专用映射，无必填 `options`：

```json
{
  "id": "javascript-info",
  "title": "现代 JavaScript 教程",
  "description": "…",
  "tone": "yellow",
  "repo": "javascript-tutorial/zh.javascript.info",
  "ref": "master",
  "adapter": "javascript-info",
  "enabled": true
}
```

- 只读取 9 个部分目录（`1-js`、`2-ui`、`3-frames-and-windows`、`4-binary`、`5-network`、`6-data-storage`、`7-animation`、`8-web-components`、`9-regular-expressions`）；仓库根目录的贡献指南、`svgs.zip`、`*.sketch` 不会复制；
- 目录有 `article.md` 视为文章；否则视为分类目录（其子目录为文章）；部分/分类有 `index.md` 时生成该层索引页；
- 生成嵌套 `meta.json`：根 `meta.json`（`root: true`）、每个部分/分类各一份；侧栏标题取 `index.md` 的 H1（否则用内置部分标题/目录名）；
- 文章输出路径示例：`content/docs/javascript-info/js/first-steps/hello-world.mdx`，对应 `/docs/javascript-info/js/first-steps/hello-world`；
- 文章目录下的练习目录（含 `task.md`）合并为 `## 练习` 下的 `<Task title="…" importance={n}>`，`solution.md` 包进 `<Solution>`（`components/mdx/tutorial-task.tsx`，原生 `<details>` 无 JS）；
- `.view` 示例目录复制到 `public/demos/javascript-info/<文章路径>/…` 并用 iframe 嵌入（带 `sandbox` 属性）；`[codetabs]` 额外生成 `<Tabs>` 源码；`[html src]` / `[js src]` 直接渲染文件内容；
- 链接：`<info:slug>`、`info:`、`mdn:`、根路径、相对文章路径（`../xx/article.md`）→ 站内路由 / MDN / `zh.javascript.info` 回退；图片与附件复制到 `public/images/…`、`public/files/…`；
- 要调整转换规则（例如上游改用了新的语法），改 `scripts/sync/adapters/javascript-info.mjs` 并补充 `tests/sync-content.test.ts` 的 fixture 用例，然后 `npm run sync -- --source javascript-info --force` 重新生成；不要手改 `content/docs/javascript-info/`。

## 基于 book.mjs 的 Markdown 教程 adapter

`python-100-days`、`javaguide`、`to-be-better-javaer`、`modern-cpp-tutorial`、`wonderful-sql`、`typescript-tutorial` 共用 `scripts/sync/book.mjs`：

- `createBookBuilder({ source, repoRoot, commit, siteRoot, publicDirs, linkAliases })` 负责页面树 → 嵌套 `meta.json`、slug 校验、链接 / 图片 / 附件重写与 MDX 安全转换；
- adapter 只需要声明页面树（`page` / `folder` 节点）与必要的上游结构解析：
  - `python-100-days.mjs`：`Day*` 目录、`番外篇`、`公开课` 与根目录资料；
  - `javaguide.mjs`：读取 `docs/.vuepress/sidebar/*.ts`，按官方侧栏组合顶层分区；
  - `to-be-better-javaer.mjs`：读取 `docs/src/.vuepress/sidebar.ts`，加上目录型分区与归档；
  - `modern-cpp-tutorial.mjs` / `wonderful-sql.mjs` / `typescript-tutorial.mjs`：按原书目录声明分组；
- `vuepress-sidebar.mjs` 在 `vm` 中求值侧栏数据模块（去掉 import/export 与类型标注，注入 `ICONS` / `sidebar` / `arraySidebar` 等桩），`resolveSidebarItems` 把侧栏路径解析为仓库文件；`directoryTreeFromFiles` 用于把目录结构转为页面树；
- 新增同类教程时优先复用 `createBookBuilder` 并在 `sources.json` 注册新 adapter，不要复制转换逻辑；转换规则测试见 `tests/sync-content.test.ts` 的 `book builder` / `vuepress sidebar loader` / `python-100-days adapter` 用例。

## 同步流程做了什么

`node scripts/sync-content.mjs`（可选 `--source <id>`、`--force`、`--check`）：

1. `git ls-remote https://github.com/<repo>.git refs/heads/<ref>` 解析当前 commit（不需要 GitHub API，也就不会消耗 API 限额；`GITHUB_TOKEN` 仅用于下载）；
2. 若 `.sync/state.json` 中该 source 的 commit 与上游相同且 `content/docs/<id>/meta.json` 存在 → 跳过；
3. 下载 `https://codeload.github.com/<repo>/tar.gz/<commit>`，用系统 `tar` 解包到 `.sync-tmp/<id>/`；
4. adapter 返回 `{ pages, assets }`，脚本写入：
   - `content/docs/<id>/index.mdx` / `<slug>.mdx`（frontmatter：`title`、`description`、`upstream`）
   - `content/docs/<id>/meta.json`（`root: true`、`pages` 顺序、`defaultOpen: false`）
   - `content/docs/meta.json`（启用的 source 列表）
   - `public/images/<id>/…`
5. 删除该 source 上一次同步产生、这次不再产生的文件；禁用/移除的 source 也会被清理；
6. 更新 `.sync/state.json`（commit、内容哈希、页数、资源数、输出清单）。

## 验证

```bash
npm run sync
npm test          # 包含「同步内容完整性」测试
npm run typecheck
npm run dev       # 或 npm run build:cloudflare-assets 生成静态包
```

批量修改 `scripts/sync/book.mjs` / `vuepress-sidebar.mjs` / 新 adapter 后，记得对受影响的 source 执行 `npm run sync -- --source <id> --force` 重新生成内容；新增 / 调整转换规则时在 `tests/sync-content.test.ts` 补充 fixture 用例。

检查清单：

- [ ] 新 source 的 `meta.json` 里 `root: true`，`pages[0]` 是 `index`
- [ ] 每篇 `.mdx` 有 frontmatter 且 `upstream` 指向正确
- [ ] `/docs/<id>` 在首页目录卡片与侧栏 tab 中出现
- [ ] 新增 Markdown 中相对链接/图片已按上表改写，代码块内内容未被误改
- [ ] `.static-docs/android/docs/<id>/….md`、`doc-sources.json`、`search-index.json` 在构建后包含新章节
