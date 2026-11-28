import { InvoiceTable } from "../components/InvoiceTable";
import { invoices, money } from "../data";

export function Invoices() {
  const open = invoices.filter((i) => i.status === "due" || i.status === "overdue");
  const overdue = invoices.filter((i) => i.status === "overdue");
  const sum = (xs: typeof invoices) => xs.reduce((n, i) => n + i.amount, 0);
  return (
    <>
      <header className="page-head">
        <h1>Invoices</h1>
        <button type="button">New invoice</button>
      </header>
      <section className="stats">
        <div className="stat">
          <span className="muted">Outstanding</span>
          <strong>{money(sum(open))}</strong>
        </div>
        <div className="stat">
          <span className="muted">Overdue</span>
          <strong>{money(sum(overdue))}</strong>
        </div>
        <div className="stat">
          <span className="muted">Invoices this quarter</span>
          <strong>{invoices.length}</strong>
        </div>
      </section>
      <InvoiceTable rows={invoices} />
    </>
  );
}
