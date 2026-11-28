import { useState } from "react";
import { day, type Invoice, type InvoiceStatus, money } from "../data";
import { StatusBadge } from "./StatusBadge";

type Filter = "all" | InvoiceStatus;

const filters: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "overdue", label: "Overdue" },
  { key: "due", label: "Due" },
  { key: "paid", label: "Paid" },
  { key: "draft", label: "Draft" },
];

const DAY_MS = 24 * 60 * 60 * 1000;

function dueHint(inv: Invoice) {
  if (inv.status !== "due" && inv.status !== "overdue") return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((new Date(`${inv.due}T00:00:00`).getTime() - today.getTime()) / DAY_MS);
  if (days < 0) return { text: `${-days} ${days === -1 ? "day" : "days"} late`, late: true };
  if (days === 0) return { text: "Due today", late: false };
  return { text: `In ${days} ${days === 1 ? "day" : "days"}`, late: false };
}

export function InvoiceTable({ rows }: { rows: Invoice[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const count = (f: Filter) => (f === "all" ? rows.length : rows.filter((r) => r.status === f).length);
  const shown = filter === "all" ? rows : rows.filter((r) => r.status === filter);
  const total = shown.reduce((n, r) => n + r.amount, 0);

  return (
    <section className="table-card">
      <div className="table-toolbar">
        <div className="seg" role="group" aria-label="Filter by status">
          {filters.map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={filter === f.key}
              className={filter === f.key ? "active" : undefined}
              onClick={() => setFilter(f.key)}
            >
              {f.label}
              <span className="seg-count">{count(f.key)}</span>
            </button>
          ))}
        </div>
        <span className="table-summary muted">
          {shown.length} {shown.length === 1 ? "invoice" : "invoices"} · <strong>{money(total)}</strong>
        </span>
      </div>
      <table className="table">
        <thead>
          <tr>
            <th>Client</th>
            <th>Issued</th>
            <th>Due</th>
            <th>Status</th>
            <th className="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((inv) => {
            const hint = dueHint(inv);
            return (
              <tr key={inv.id}>
                <td>
                  <div className="cell-stack">
                    <span className="cell-main">{inv.client}</span>
                    <span className="mono muted">{inv.id}</span>
                  </div>
                </td>
                <td className="muted">{day(inv.issued)}</td>
                <td>
                  <div className="cell-stack">
                    <span>{day(inv.due)}</span>
                    {hint && <span className={hint.late ? "hint hint-late" : "hint"}>{hint.text}</span>}
                  </div>
                </td>
                <td>
                  <StatusBadge status={inv.status} />
                </td>
                <td className="num amount">{money(inv.amount)}</td>
              </tr>
            );
          })}
          {shown.length === 0 && (
            <tr>
              <td colSpan={5} className="table-empty muted">
                No invoices with this status.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}
