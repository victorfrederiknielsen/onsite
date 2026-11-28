import { balanceOf, customer, daysBetween, money, overdueInvoices, overdueTotal, TODAY } from "../../data";
import { href } from "../../router";

export function OverdueCallout() {
  const late = overdueInvoices();
  if (late.length === 0) return null;
  const oldest = late.reduce((a, b) => (a.due < b.due ? a : b));
  return (
    <section className="callout callout-bad" aria-label="Overdue invoices">
      <div className="callout-icon" aria-hidden="true">
        !
      </div>
      <div className="callout-text">
        <strong>
          {late.length} invoices are overdue, {money(overdueTotal())} in total.
        </strong>
        <span>
          The oldest is <a href={`#/invoices/${oldest.id}`}>{oldest.id}</a> from {customer(oldest.customerId).name},{" "}
          {daysBetween(oldest.due, TODAY)} days late ({money(balanceOf(oldest))}).
        </span>
      </div>
      <a className="button-link" href={href("/invoices", { status: "overdue" })}>
        Review overdue
      </a>
    </section>
  );
}
