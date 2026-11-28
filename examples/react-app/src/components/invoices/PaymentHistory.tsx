import { day, money, type Payment } from "../../data";

export function PaymentHistory({ payments }: { payments: Payment[] }) {
  if (payments.length === 0) return <p className="muted">No payments yet.</p>;
  return (
    <ol className="payments">
      {payments.map((p) => (
        <li key={`${p.date}-${p.amount}-${p.method}`}>
          <span className="pay-dot" aria-hidden="true" />
          <span>
            <strong>{money(p.amount)}</strong> by {p.method.toLowerCase()}
          </span>
          <time dateTime={p.date} className="muted">
            {day(p.date)}
          </time>
        </li>
      ))}
    </ol>
  );
}
