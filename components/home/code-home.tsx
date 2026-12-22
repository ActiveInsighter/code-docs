import clsx from 'clsx';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { IntentLink as Link } from '@/components/intent-link';
import { getHomeData } from '@/lib/home/catalog.server';
import { siteConfig } from '@/lib/site-config';
import styles from './code-home.module.css';
import hero from './hero.module.css';
import home from './home.module.css';
import { SearchButton } from './search-button';

const numberFormat = new Intl.NumberFormat('zh-CN');

const LOOP_SNIPPET = `while True:
    response = client.messages.create(
        model=MODEL, system=SYSTEM,
        messages=messages, tools=TOOLS,
    )
    messages.append({"role": "assistant",
                     "content": response.content})

    tool_calls = [b for b in response.content
                  if b.type == "tool_use"]
    if not tool_calls:
        return

    results = [run_tool(b) for b in tool_calls]
    messages.append({"role": "user",
                     "content": results})`;

export function CodeHome() {
  const data = getHomeData();
  const firstSource = data.sources[0];
  const firstChapter =
    firstSource?.chapters.find((chapter) => chapter.tag === 's01') ?? firstSource?.chapters[0];
  const totalWords = `${(data.totals.characters / 10_000).toFixed(1)} 万`;

  return (
    <div className={home.page}>
      <section className={hero.hero} aria-labelledby="home-title">
        <div className={hero.intro}>
          <h1 id="home-title" className={hero.title}>
            把 Claude Code 拆开，
            <br />
            从零造一个 Harness。
          </h1>
          <div className={hero.side}>
            <p className={hero.lead}>
              同步自开源仓库的编程与 AI 工程教程。第一套是《Learn Claude Code》：17 章主线，从
              <code>while True</code> 的 Agent 循环出发，一路走到工具分发、权限、Hooks、上下文压缩、任务系统、MCP
              与多 Agent 团队。
            </p>
            <div className={hero.actions}>
              <Link href={firstSource?.href ?? '/docs/'} className={clsx(home.button, home.buttonPrimary)}>
                开始阅读
                <ArrowRight aria-hidden="true" />
              </Link>
              <SearchButton className={clsx(home.button, home.buttonGhost)} kbdClassName={home.kbd} />
            </div>
          </div>
        </div>

        <div className={hero.board}>
          <div className={hero.boardBar}>
            <span className={hero.boardTitle}>教程目录</span>
            <dl className={hero.stats}>
              <div>
                <dt>教程</dt>
                <dd>{numberFormat.format(data.totals.sources)}</dd>
              </div>
              <div>
                <dt>章节</dt>
                <dd>{numberFormat.format(data.totals.chapters)}</dd>
              </div>
              <div>
                <dt>约</dt>
                <dd>{totalWords}字</dd>
              </div>
            </dl>
          </div>

          <div className={styles.outline}>
            {data.sources.map((source) => (
              <section key={source.id} className={clsx(home.tone, styles.source)} data-tone={source.tone}>
                <header className={styles.sourceHead}>
                  <h2 className={styles.sourceName}>
                    <Link href={source.href}>{source.title}</Link>
                  </h2>
                  <p className={styles.sourceDescription}>{source.description}</p>
                </header>
                <ol className={styles.chapters}>
                  {source.chapters.map((chapter, index) => (
                    <li key={chapter.url} className={styles.chapterItem}>
                      <Link
                        href={chapter.url}
                        className={styles.chapter}
                        data-index={index === 0 ? '' : undefined}
                      >
                        <span className={styles.chapterTag}>{chapter.tag || String(index).padStart(2, '0')}</span>
                        <span className={styles.chapterBody}>
                          <span className={styles.chapterTitle}>{chapter.title}</span>
                          {chapter.description && (
                            <span className={styles.chapterDesc}>{chapter.description}</span>
                          )}
                        </span>
                        <ArrowUpRight className={styles.chapterArrow} aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ol>
              </section>
            ))}
          </div>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="specimens-title">
        <div className={home.sectionHead}>
          <h2 id="specimens-title" className={home.sectionTitle}>
            教程里不只有文字
          </h2>
          <p className={home.sectionNote}>
            每章围绕一个 Harness 机制展开：先讲清问题，再看最小实现，最后对照能跑的
            <code>code.py</code>。图示、源码与章节链接随上游仓库自动同步。
          </p>
        </div>

        <div className={styles.tiles}>
          <article className={clsx(home.tone, styles.tile)} data-tone="orange" data-area="loop">
            <header className={styles.tileHead}>
              <span className={styles.tag}>s01</span>
              <h3 className={styles.tileTitle}>一个循环，就是全部秘密</h3>
            </header>
            <pre className={styles.code} aria-label="Agent 循环示意代码">
              <code>{LOOP_SNIPPET}</code>
            </pre>
            <footer className={styles.tileFoot}>
              {firstChapter && (
                <Link href={firstChapter.url} className={styles.tileLink}>
                  读第一章：Agent Loop
                  <ArrowUpRight aria-hidden="true" />
                </Link>
              )}
              {firstSource && (
                <Link href={firstSource.href} className={styles.tileLink}>
                  从导读开始
                  <ArrowUpRight aria-hidden="true" />
                </Link>
              )}
            </footer>
          </article>

          <article className={clsx(home.tone, styles.tile)} data-tone="blue" data-area="howto">
            <header className={styles.tileHead}>
              <span className={styles.tag}>怎么读</span>
              <h3 className={styles.tileTitle}>每一章都能直接动手</h3>
            </header>
            <ul className={styles.points}>
              <li>
                <strong>问题 → 解决方案 → 工作原理</strong>
                <span>每章只加一个机制，篇幅五到十分钟，顺着读或跳着读都行。</span>
              </li>
              <li>
                <strong>配套源码可运行</strong>
                <span>每章目录里的 code.py 都能直接跑，章节顶部的语言链接可跳回 GitHub 看原文。</span>
              </li>
              <li>
                <strong>Markdown 随取随用</strong>
                <span>每篇都有 .md 版本，/doc-sources.json 与 /android/docs/… 供客户端离线导出。</span>
              </li>
            </ul>
            <footer className={styles.tileFoot}>
              <a href="/llms.txt" className={styles.tileLink}>
                全部文档索引
                <ArrowUpRight aria-hidden="true" />
              </a>
              <a href={siteConfig.repository.url} target="_blank" rel="noreferrer" className={styles.tileLink}>
                本站 GitHub 仓库
                <ArrowUpRight aria-hidden="true" />
              </a>
            </footer>
          </article>
        </div>
      </section>

      <footer className={home.footer}>
        <span className={home.footerBrand}>{siteConfig.name}</span>
        <nav aria-label="更多资源">
          {firstSource && <Link href={firstSource.href}>开始阅读</Link>}
          <a href="/llms.txt">全部文档目录</a>
          <a href="/doc-sources.json">文档源清单</a>
          <a href={siteConfig.repository.url} target="_blank" rel="noreferrer">
            GitHub
          </a>
        </nav>
      </footer>
    </div>
  );
}
