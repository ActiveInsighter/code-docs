import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[70vh] w-full max-w-xl flex-col items-start justify-center gap-4 px-6 py-16">
      <p className="text-sm font-medium text-fd-muted-foreground">404</p>
      <h1 className="text-2xl font-semibold tracking-tight">没有找到这个页面</h1>
      <p className="text-fd-muted-foreground">
        链接可能已经失效，或者这篇教程还没有同步过来。
      </p>
      <div className="flex flex-wrap gap-3 pt-2">
        <Link
          href="/"
          className="rounded-full bg-fd-primary px-4 py-2 text-sm font-medium text-fd-primary-foreground"
        >
          返回首页
        </Link>
        <Link
          href="/docs/learn-claude-code"
          className="rounded-full bg-fd-secondary px-4 py-2 text-sm font-medium text-fd-secondary-foreground"
        >
          打开 Learn Claude Code
        </Link>
      </div>
    </main>
  );
}
