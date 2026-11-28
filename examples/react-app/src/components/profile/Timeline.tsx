import type { ReactNode } from "react";

import { day, time } from "../../data";

export interface TimelineItem {
  id: string;
  at: string;
  title: ReactNode;
  body?: string;
  href?: string;
  kind: string;
}

/** Events grouped by day, newest first, on a vertical line. */
export function Timeline({ items }: { items: TimelineItem[] }) {
  const sorted = [...items].sort((a, b) => (a.at < b.at ? 1 : -1));
  const days = [...new Set(sorted.map((i) => i.at.slice(0, 10)))];
  if (sorted.length === 0) return <p className="muted">Nothing has happened yet.</p>;
  return (
    <div className="timeline">
      {days.map((d) => (
        <section key={d}>
          <h3 className="timeline-day">{day(d)}</h3>
          <ol>
            {sorted
              .filter((i) => i.at.startsWith(d))
              .map((i) => (
                <li key={i.id} className={`tl-${i.kind}`}>
                  <span className="tl-dot" aria-hidden="true" />
                  <div className="tl-main">
                    <div className="tl-title">{i.href ? <a href={i.href}>{i.title}</a> : i.title}</div>
                    {i.body && <p className="tl-body">{i.body}</p>}
                  </div>
                  <time dateTime={i.at} className="muted">
                    {i.at.length > 10 ? time(i.at) : ""}
                  </time>
                </li>
              ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
