import { customer, day, type Message, time } from "../../data";
import { Avatar } from "../ui/Avatar";

const labels = { billing: "Billing", project: "Project", support: "Support" };

export function MessageView({ message: m, onUnread }: { message: Message; onUnread: () => void }) {
  const c = customer(m.customerId);
  return (
    <article className="message-view">
      <header className="message-head">
        <div className="message-head-top">
          <span className={`label label-${m.label}`}>{labels[m.label]}</span>
          <div className="head-actions">
            <button type="button" className="secondary small-button" onClick={onUnread}>
              Mark unread
            </button>
            <button type="button" className="secondary small-button">
              Archive
            </button>
          </div>
        </div>
        <h2>{m.subject}</h2>
        <div className="message-sender">
          <Avatar name={m.from} size={36} />
          <div>
            <strong>{m.from}</strong>
            <div className="muted small">
              <a href={`#/customers/${c.id}`}>{c.name}</a> · {day(m.at)} at {time(m.at)}
            </div>
          </div>
        </div>
      </header>
      <div className="message-body">
        {m.body.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </div>
      {m.href && (
        <a className="related-card" href={m.href}>
          <span className="eyebrow">Related</span>
          <span>{m.href.includes("/invoices/") ? `Open ${m.href.split("/").pop()}` : "Open the record"}</span>
        </a>
      )}
      <form className="reply" onSubmit={(e) => e.preventDefault()}>
        <textarea className="input" rows={3} placeholder={`Reply to ${m.from}`} aria-label="Reply" />
        <div className="reply-actions">
          <button type="submit">Send reply</button>
        </div>
      </form>
    </article>
  );
}
