import type { ReactNode } from "react";

/** A titled box of links to related records. */
export function RelatedList({
  title,
  items,
  more,
  empty = "None yet.",
}: {
  title: string;
  items: { id: string; href: string; label: string; meta?: ReactNode }[];
  more?: { href: string; label: string };
  empty?: string;
}) {
  return (
    <section className="panel related">
      <header className="panel-head">
        <h2>{title}</h2>
        {more && <a href={more.href}>{more.label}</a>}
      </header>
      {items.length === 0 ? (
        <p className="muted">{empty}</p>
      ) : (
        <ul>
          {items.map((i) => (
            <li key={i.id}>
              <a href={i.href}>{i.label}</a>
              {i.meta && <span className="muted">{i.meta}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
