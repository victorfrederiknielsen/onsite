import { InvoiceTable } from "../components/InvoiceTable";
import { InvoiceFilters, matchesStatus, type StatusFilter } from "../components/invoices/InvoiceFilters";
import { balanceOf, findCustomer, invoices, money, sum } from "../data";
import type { PageProps } from "../router";

export function Invoices({ route }: PageProps) {
  const status = (route.query.get("status") ?? "all") as StatusFilter;
  const client = findCustomer(route.query.get("customer") ?? "");
  return (
    <>
      <header className="page-head">
        <h1>Invoices</h1>
        <button type="button">New invoice</button>
      </header>
      <section className="stats">
        <div className="stat">
          <span className="muted">Outstanding</span>
          <strong>{money(sum(invoices.filter((i) => matchesStatus(i, "open")).map(balanceOf)))}</strong>
        </div>
        <div className="stat">
          <span className="muted">Overdue</span>
          <strong>{money(sum(invoices.filter((i) => i.status === "overdue").map(balanceOf)))}</strong>
        </div>
        <div className="stat">
          <span className="muted">Invoices this quarter</span>
          <strong>{invoices.filter((i) => i.issued >= "2026-10-01").length}</strong>
        </div>
      </section>
      <InvoiceFilters route={route} status={status} client={client} />
      <InvoiceTable
        rows={invoices.filter((i) => matchesStatus(i, status) && (!client || i.customerId === client.id)).reverse()}
      />
    </>
  );
}
