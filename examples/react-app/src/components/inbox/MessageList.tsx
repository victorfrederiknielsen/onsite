import { ago, type Message } from "../../data";
import { href } from "../../router";
import { Avatar } from "../ui/Avatar";

export function MessageList({
  items,
  selected,
  read,
  filter,
}: {
  items: Message[];
  selected: string;
  read: Set<string>;
  filter: string;
}) {
  if (items.length === 0) return <p className="muted list-empty">No messages here.</p>;
  return (
    <ul className="message-list">
      {items.map((m) => {
        const unread = !read.has(m.id);
        return (
          <li key={m.id}>
            <a
              href={href(`/inbox/${m.id}`, { filter: filter === "all" ? null : filter })}
              aria-current={m.id === selected ? "true" : undefined}
              className={unread ? "message-row unread" : "message-row"}
            >
              <Avatar name={m.from} size={34} />
              <span className="message-main">
                <span className="message-top">
                  <span className="message-from">{m.from}</span>
                  <time dateTime={m.at}>{ago(m.at)}</time>
                </span>
                <span className="message-subject">{m.subject}</span>
                <span className="message-preview">{m.body[1]}</span>
              </span>
              {unread && <span className="unread-dot" role="img" aria-label="Unread" />}
            </a>
          </li>
        );
      })}
    </ul>
  );
}
