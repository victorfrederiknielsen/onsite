import { useState } from "react";

import { Toggle } from "../ui/Toggle";

const events = [
  { id: "paid", label: "An invoice is paid", text: "Also for part payments." },
  { id: "overdue", label: "An invoice is overdue", text: "The day after the due date, then every 7 days." },
  { id: "viewed", label: "A customer views an invoice", text: "" },
  { id: "assigned", label: "A task is assigned to me", text: "" },
  { id: "mention", label: "Someone mentions me", text: "In task comments." },
  { id: "digest", label: "Weekly summary", text: "Every Monday at 8:00." },
];

type Channel = "email" | "app";

export function NotificationsTab() {
  const [on, setOn] = useState<Record<string, boolean>>({
    "paid:email": true,
    "paid:app": true,
    "overdue:email": true,
    "overdue:app": true,
    "viewed:app": true,
    "assigned:email": true,
    "assigned:app": true,
    "mention:app": true,
    "digest:email": true,
  });
  const toggle = (id: string, c: Channel) => (v: boolean) => setOn((s) => ({ ...s, [`${id}:${c}`]: v }));
  return (
    <div className="settings-form">
      <section className="settings-section">
        <div className="settings-intro">
          <h2>Notifications</h2>
          <p className="muted">Choose what reaches you, and where.</p>
        </div>
        <div className="settings-fields">
          <table className="notify-table">
            <thead>
              <tr>
                <th>Event</th>
                <th>Email</th>
                <th>In the app</th>
              </tr>
            </thead>
            <tbody>
              {events.map((e) => (
                <tr key={e.id}>
                  <td>
                    {e.label}
                    {e.text && <div className="muted small">{e.text}</div>}
                  </td>
                  <td>
                    <Toggle
                      checked={!!on[`${e.id}:email`]}
                      onChange={toggle(e.id, "email")}
                      label={`${e.label}, email`}
                    />
                  </td>
                  <td>
                    <Toggle
                      checked={!!on[`${e.id}:app`]}
                      onChange={toggle(e.id, "app")}
                      label={`${e.label}, in the app`}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="settings-section">
        <div className="settings-intro">
          <h2>Quiet hours</h2>
        </div>
        <div className="settings-fields">
          <div className="row">
            <label>
              From
              <input type="time" defaultValue="19:00" />
            </label>
            <label>
              To
              <input type="time" defaultValue="08:00" />
            </label>
          </div>
        </div>
      </section>
    </div>
  );
}
