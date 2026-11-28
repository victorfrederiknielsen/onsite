import { useState } from "react";

const apps = [
  { id: "stripe", name: "Stripe", text: "Take card payments on every invoice.", color: "#635bff", on: true },
  { id: "qb", name: "QuickBooks", text: "Sync invoices and payments to your books.", color: "#2ca01c", on: false },
  { id: "slack", name: "Slack", text: "Post paid and overdue invoices to a channel.", color: "#e01e5a", on: true },
  { id: "drive", name: "Google Drive", text: "Save a PDF of each invoice to a folder.", color: "#1a73e8", on: false },
  { id: "xero", name: "Xero", text: "Sync contacts and invoices.", color: "#13b5ea", on: false },
  { id: "zapier", name: "Zapier", text: "Connect Ledgerly to 6,000 other apps.", color: "#ff4f00", on: false },
];

export function IntegrationsTab() {
  const [on, setOn] = useState<Record<string, boolean>>(Object.fromEntries(apps.map((a) => [a.id, a.on])));
  return (
    <div className="integrations">
      {apps.map((a) => (
        <article key={a.id} className="integration">
          <span className="integration-logo" style={{ background: a.color }} aria-hidden="true">
            {a.name[0]}
          </span>
          <div>
            <h3>
              {a.name} {on[a.id] && <span className="connected">Connected</span>}
            </h3>
            <p className="muted">{a.text}</p>
          </div>
          <button
            type="button"
            className={on[a.id] ? "secondary" : undefined}
            onClick={() => setOn((s) => ({ ...s, [a.id]: !s[a.id] }))}
          >
            {on[a.id] ? "Disconnect" : "Connect"}
          </button>
        </article>
      ))}
    </div>
  );
}
