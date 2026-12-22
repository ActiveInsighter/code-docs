import clsx from 'clsx';
import { ArrowRight, ArrowUpRight, FileText, RefreshCw, Search, Smartphone } from 'lucide-react';
import { IntentLink as Link } from '@/components/intent-link';
import { getHomeData } from '@/lib/home/catalog.server';
import { siteConfig } from '@/lib/site-config';
import styles from './code-home.module.css';
import { SearchButton } from './search-button';

const numberFormat = new Intl.NumberFormat('zh-CN');

const LOOP_SNIPPET = `while True:
    response = model(messages, tools)
    if not response.tool_calls:
        return
    messages.append(run_tools(response))`;

const FEATURES = [
  {
    icon: RefreshCw,
    title: '自动同步上游',
    text: '每 6 小时检查一次 GitHub 仓库，上游有更新就自动提交并重新部署。',
  },
  {
    icon: Search,
    title: '全文搜索',
    text: '静态分层的 ZBSearch 索引，在浏览器本地检索，无需任何搜索服务。',
  },
  {
    icon: FileText,
    title: 'Markdown 随取随用',
    text: '每篇文章都能一键复制或下载 .md，另附 /llms.txt 目录供 AI 阅读。',
  },
  {
    icon: Smartphone,
    title: 'Android 离线阅读',
    text: '自动生成 /android/docs/…md 与阅读器清单，导入手机即可离线看。',
  },
];

function formatWords(characters: number): string {
  if (characters >= 10_000) return `${(characters / 10_000).toFixed(1)} 万`;
  return numberFormat.format(characters);
}

function formatDuration(minutes: number): string {
  if (minutes >= 120) {
    const hours = minutes / 60;
    return `${hours >= 10 ? Math.round(hours) : hours.toFixed(1).replace(/\.0$/u, '')} 小时`;
  }
  return `${minutes} 分钟`;
}

export function CodeHome() {
  const data = getHomeData();
  const first = data.sources[0];

  return (
    <div className={styles.page}>
      <section className={styles.hero} aria-labelledby="home-title">
        <div className={styles.heroGlow} aria-hidden="true" />

        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>
            <span className={styles.pulse} aria-hidden="true" />
            开源教程 · 自动同步
          </p>
          <h1 id="home-title" className={styles.title}>
            把优秀的开源教程，
            <br />
            <span className={styles.titleAccent}>读成一本慢慢看的书。</span>
          </h1>
          <p className={styles.lead}>
            定时从 GitHub 同步上游仓库的教程内容，整理成章节清晰的文档站。支持全文搜索、Mermaid
            图示与可交互示例，一键复制或下载 Markdown，也能离线导入 Android 阅读器。
          </p>
          <div className={styles.ctaRow}>
            {first && (
              <Link href={first.href} className={styles.primaryCta}>
                开始阅读
                <ArrowRight aria-hidden="true" />
              </Link>
            )}
            <SearchButton className={styles.secondaryCta} kbdClassName={styles.kbd} />
          </div>
          <dl className={styles.metrics}>
            <div>
              <dt>收录教程</dt>
              <dd>{numberFormat.format(data.totals.sources)}</dd>
            </div>
            <div>
              <dt>章节页面</dt>
              <dd>{numberFormat.format(data.totals.pages)}</dd>
            </div>
            <div>
              <dt>总字数</dt>
              <dd>{formatWords(data.totals.characters)}字</dd>
            </div>
            <div>
              <dt>同步间隔</dt>
              <dd>6 小时</dd>
            </div>
          </dl>
        </div>

        <div className={styles.heroArt} aria-hidden="true">
          <div className={styles.artBack} data-tone="yellow">
            <span className={styles.artKicker}>现代 JavaScript 教程</span>
            <p className={styles.artHeading}>从语言基础，到浏览器与网络。</p>
            <p className={styles.artText}>9 个部分 · 174 篇文章 · 练习题可折叠查看答案</p>
            <div className={styles.artChips}>
              <span>语言核心</span>
              <span>DOM 与事件</span>
              <span>正则表达式</span>
            </div>
          </div>
          <div className={styles.artFront} data-tone="orange">
            <span className={styles.artTag}>s01 · Agent Loop</span>
            <p className={styles.artHeading}>一个循环，就是全部秘密。</p>
            <pre className={styles.artCode}>
              <code>{LOOP_SNIPPET}</code>
            </pre>
            <div className={styles.artFoot}>
              <span>Learn Claude Code</span>
              <span>17 章主线</span>
            </div>
          </div>
        </div>
      </section>

      <section className={styles.library} aria-labelledby="library-title">
        <header className={styles.sectionHead}>
          <div>
            <p className={styles.kicker}>LIBRARY</p>
            <h2 id="library-title" className={styles.sectionTitle}>
              教程库
            </h2>
          </div>
          <p className={styles.sectionNote}>
            全部内容来自公开的开源教程仓库，保留原作者的章节顺序；上游更新后自动同步到这里。
          </p>
        </header>

        <div className={styles.cards}>
          {data.sources.map((item, index) => (
            <article
              key={item.id}
              className={styles.card}
              data-tone={item.tone}
              data-layout={item.sections.length > 0 ? 'sections' : 'chapters'}
            >
              <header className={styles.cardHead}>
                <div className={styles.cardIndex} aria-hidden="true">
                  {String(index + 1).padStart(2, '0')}
                </div>
                <div className={styles.cardIntro}>
                  <p className={styles.cardMeta}>
                    <span className={styles.badge}>
                      {item.sections.length > 0
                        ? `${item.sections.length} 个部分 · ${item.totals.articles} 篇`
                        : `${item.totals.articles} 章`}
                    </span>
                    <span className={styles.repo}>{item.repo}</span>
                    <span>约 {formatWords(item.totals.characters)}字</span>
                    <span>≈ {formatDuration(item.totals.minutes)}</span>
                  </p>
                  <h3 className={styles.cardTitle}>
                    <Link href={item.href}>{item.title}</Link>
                  </h3>
                  <p className={styles.cardDesc}>{item.description}</p>
                </div>
                <Link href={item.href} className={styles.cardCta}>
                  进入教程
                  <ArrowUpRight aria-hidden="true" />
                </Link>
              </header>

              {item.sections.length > 0 ? (
                <nav className={styles.grid} aria-label={`${item.title} 目录`}>
                  {item.sections.map((section, sectionIndex) => (
                    <Link key={section.href} href={section.href} className={styles.item}>
                      <span className={styles.itemNum}>{String(sectionIndex + 1).padStart(2, '0')}</span>
                      <span className={styles.itemName}>{section.name}</span>
                      <span className={styles.itemCount}>{section.pages} 篇</span>
                    </Link>
                  ))}
                </nav>
              ) : (
                <nav className={styles.grid} aria-label={`${item.title} 章节`}>
                  {item.chapters.map((chapter) => (
                    <Link
                      key={chapter.url}
                      href={chapter.url}
                      className={clsx(styles.item, styles.chapterItem)}
                    >
                      <span className={styles.itemTag}>{chapter.tag}</span>
                      <span className={styles.itemName}>{chapter.title}</span>
                    </Link>
                  ))}
                </nav>
              )}
            </article>
          ))}
        </div>
      </section>

      <section className={styles.features} aria-label="站点特性">
        {FEATURES.map((feature) => {
          const Icon = feature.icon;
          return (
            <div key={feature.title} className={styles.feature}>
              <span className={styles.featureIcon}>
                <Icon aria-hidden="true" />
              </span>
              <h3 className={styles.featureTitle}>{feature.title}</h3>
              <p className={styles.featureText}>{feature.text}</p>
            </div>
          );
        })}
      </section>

      <footer className={styles.footer}>
        <div className={styles.footerBrand}>
          <span>{siteConfig.name}</span>
          <p>开源教程的静态文档镜像 · 内容版权归各上游作者所有</p>
        </div>
        <nav className={styles.footerNav} aria-label="更多资源">
          <a href="/llms.txt">文档索引</a>
          <a href="/doc-sources.json">阅读器清单</a>
          <a href={siteConfig.repository.url} target="_blank" rel="noreferrer">
            GitHub
          </a>
        </nav>
      </footer>
    </div>
  );
}
