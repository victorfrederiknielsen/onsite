import { type Activity, ago, member } from "../../data";

const marks: Record<Activity["kind"], string> = {
  payment: "$",
  sent: "→",
  viewed: "◉",
  comment: "“",
  task: "✓",
  customer: "+",
  reminder: "!",
  overdue: "!",
};

/** A short list of what happened. Each row links to its record. */
export function ActivityList({ items }: { items: Activity[] }) {
  return (
    <ul className="activity">
      {items.map((a) => {
        const who = member(a.actorId);
        return (
          <li key={a.id}>
            <a href={a.href} className={`activity-row kind-${a.kind}`}>
              <span className="activity-mark" aria-hidden="true">
                {marks[a.kind]}
              </span>
              <span className="activity-text">
                {who && <strong>{who.name} </strong>}
                {a.text}
              </span>
              <time dateTime={a.at}>{ago(a.at)}</time>
            </a>
          </li>
        );
      })}
    </ul>
  );
}
