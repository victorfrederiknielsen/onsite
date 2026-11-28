import "../components/inbox/inbox.css";

import { useEffect, useState } from "react";

import { MessageList } from "../components/inbox/MessageList";
import { MessageView } from "../components/inbox/MessageView";
import { EmptyState } from "../components/ui/EmptyState";
import { messages } from "../data";
import { href, type PageProps } from "../router";

const filters = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "billing", label: "Billing" },
  { id: "project", label: "Projects" },
  { id: "support", label: "Support" },
];

export function Inbox({ params, route }: PageProps) {
  const filter = route.query.get("filter") ?? "all";
  const [read, setRead] = useState(() => new Set(messages.filter((m) => !m.unread).map((m) => m.id)));
  const selected = messages.find((m) => m.id === params.id);

  // Opening a message marks it read.
  useEffect(() => {
    if (selected) setRead((s) => (s.has(selected.id) ? s : new Set(s).add(selected.id)));
  }, [selected]);

  const shown = messages.filter((m) =>
    filter === "all" ? true : filter === "unread" ? !read.has(m.id) || m.id === selected?.id : m.label === filter,
  );
  const unread = messages.filter((m) => !read.has(m.id)).length;

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Inbox</h1>
          <p className="muted">{unread ? `${unread} unread` : "All caught up"}</p>
        </div>
      </header>
      <div className={selected ? "inbox has-selection" : "inbox"}>
        <div className="inbox-list">
          <nav className="chips inbox-filters" aria-label="Filter messages">
            {filters.map((f) => (
              <a
                key={f.id}
                className="chip"
                href={href(selected ? `/inbox/${selected.id}` : "/inbox", { filter: f.id === "all" ? null : f.id })}
                aria-current={f.id === filter ? "true" : undefined}
              >
                {f.label}
              </a>
            ))}
          </nav>
          <MessageList items={shown} selected={selected?.id ?? ""} read={read} filter={filter} />
        </div>
        <div className="inbox-detail">
          {selected ? (
            <>
              <a className="back-link" href={href("/inbox", { filter: filter === "all" ? null : filter })}>
                ← All messages
              </a>
              <MessageView
                message={selected}
                onUnread={() =>
                  setRead((s) => {
                    const n = new Set(s);
                    n.delete(selected.id);
                    return n;
                  })
                }
              />
            </>
          ) : (
            <EmptyState title="Pick a message">Choose a message on the left to read it here.</EmptyState>
          )}
        </div>
      </div>
    </>
  );
}
