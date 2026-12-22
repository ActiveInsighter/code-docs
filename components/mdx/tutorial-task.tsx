import type { ReactNode } from 'react';

/*
 * Tutorial exercise blocks used by synced tutorials (现代 JavaScript 教程).
 *
 *   <Task title="显示一个提示语" importance={5}>
 *     …task description…
 *     <Solution>…answer…</Solution>
 *   </Task>
 *
 * Server components: the answer uses a native <details> element, so it works
 * without JavaScript. Styles live in styles/tutorial.css.
 */
export interface TaskProps {
  title: string;
  /** Upstream difficulty score 1-5 (javascript.info `importance`). */
  importance?: number;
  children: ReactNode;
}

export function Task({ title, importance, children }: TaskProps) {
  const stars = typeof importance === 'number' && importance > 0 ? Math.min(5, Math.round(importance)) : 0;

  return (
    <section className="tutorial-task">
      <header className="tutorial-task-head">
        <span className="tutorial-task-badge">练习</span>
        <h3 className="tutorial-task-title">{title}</h3>
        {stars > 0 && (
          <span className="tutorial-task-stars" aria-label={`重要程度 ${stars} / 5`}>
            {'●'.repeat(stars)}
            {'○'.repeat(5 - stars)}
          </span>
        )}
      </header>
      <div className="tutorial-task-body">{children}</div>
    </section>
  );
}

export function Solution({ children }: { children: ReactNode }) {
  return (
    <details className="tutorial-solution">
      <summary>查看答案</summary>
      <div className="tutorial-solution-body">{children}</div>
    </details>
  );
}
