# AGENTS.md — code-docs

本仓库是 code.any1.tech 的源码：Fumadocs + Next.js 16 静态文档站，内容由上游开源教程仓库同步而来。

## 关键约定

- **同步产物勿手改**：`content/docs/<source-id>/**`、`public/images/<source-id>/**`、`.sync/state.json` 由 `npm run sync` 生成。要修正这些内容，改上游或 `scripts/sync/adapters/*`，然后重新同步。
- **新增教程只改 `sources.json`**（必要时新增 adapter）；首页、侧栏、搜索、Markdown / Android 导出会自动适配，不需要改页面代码。当前启用 `learn-claude-code`、`javascript-info`、`python-100-days`、`javaguide`、`to-be-better-javaer`、`modern-cpp-tutorial`、`wonderful-sql`、`typescript-tutorial` 八个 source；`javascript-info` 需要 `Task` / `Solution` 组件（`components/mdx/tutorial-task.tsx`）和 `styles/tutorial.css`；后六个 Markdown 教程共用 `scripts/sync/book.mjs`（MDX 安全转换、链接 / 图片 / 附件重写、页面树与 meta.json 生成），其中 JavaGuide 与二哥的 Java 进阶之路还通过 `scripts/sync/vuepress-sidebar.mjs` 读取上游 VuePress 侧栏配置。
- **站内教程链接写成 `/docs/<source-id>/<slug>`（不带末尾斜杠）**，Android 阅读器依赖这个格式把 `/docs/x` 映射到 `/android/docs/x.md`。
- 视觉复用 study-docs 的设计 token（`styles/tokens/*`、`app/global.css`、`app/flat-ui.css`、`app/docs/docs-typography.css`、`components/home/*`），不要另起一套配色或字体。
- 依赖版本与 study-docs 保持同一代：Next 16.5.x、Fumadocs 16.17.x、fumadocs-mdx 15.4.x、Tailwind 4.3.x、React 19.3.x、Mermaid 12.2.0（`postinstall` 会应用 block-layout 补丁与侧栏 `defaultOpen` 补丁，升级前先读脚本注释）。
- `next.config.mjs` 用于开发（含 `.md` 改写与安全响应头）；静态构建会把 `scripts/static-root-layout.tsx` 覆盖到 `app/layout.tsx`、`next.config.static.mjs` 覆盖到 `next.config.mjs`。两边保持字体变量名与样式引入一致。

## 构建与验证

- 改完代码至少运行：`npm test`、`npm run typecheck`。
- 只有需要验证静态产物或发布时才运行完整构建：`npm run build:cloudflare-assets`（生成 `.static-docs/`，含搜索索引、`/docs/**.md`、`/android/docs/**.md`、`doc-sources.json`、`doc-versions.json`）。
- 提交前可运行 `npm run sync:check` 确认同步状态与上游一致（需要网络访问 GitHub）。
- 部署到 Cloudflare 需要仓库 Secrets `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`（见 README）。不要把任何密钥写进仓库；`NEXT_PUBLIC_SITE_URL` 是唯一的公开站点配置。

## 工作流

- `.github/workflows/sync-content.yml`：每 6 小时定时 + 手动 + `sources.json`/同步脚本变更时运行；有变化会提交并显式触发 `deploy-cloudflare.yml`。
- `.github/workflows/deploy-cloudflare.yml`：PR / push main / 手动；测试 → 类型检查 → 静态构建 → 校验 → `wrangler deploy`（无 Secrets 时跳过部署但完成全部校验）。
