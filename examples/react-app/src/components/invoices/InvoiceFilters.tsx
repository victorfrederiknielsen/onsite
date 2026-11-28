import { type Customer, type Invoice, invoices } from "../../data";
import { href, type Route, withQuery } from "../../router";

export type StatusFilter = "all" | "open" | "overdue" | "due" | "paid" | "draft";

const filters: { id: StatusFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "open", label: "Open" },
  { id: "overdue", label: "Overdue" },
  { id: "due", label: "Due" },
  { id: "paid", label: "Paid" },
  { id: "draft", label: "Draft" },
];

export const matchesStatus = (i: Invoice, f: StatusFilter) =>
  f === "all" || (f === "open" ? i.status === "due" || i.status === "overdue" : i.status === f);

/** Status chips that are links (#/invoices?status=overdue), and the customer filter when one is set. */
export function InvoiceFilters({
  route,
  status,
  client,
}: {
  route: Route;
  status: StatusFilter;
  client: Customer | undefined;
}) {
  const base = client ? invoices.filter((i) => i.customerId === client.id) : invoices;
  return (
    <div className="filter-row">
      <nav className="chips" aria-label="Filter by status">
        {filters.map((f) => (
          <a
            key={f.id}
            href={withQuery(route, { status: f.id === "all" ? null : f.id })}
            aria-current={f.id === status ? "true" : undefined}
            className="chip"
          >
            {f.label}
            <span className="count">{base.filter((i) => matchesStatus(i, f.id)).length}</span>
          </a>
        ))}
      </nav>
      {client && (
        <p className="filter-note">
          Showing invoices for <a href={`#/customers/${client.id}`}>{client.name}</a>.{" "}
          <a href={href("/invoices", { status: status === "all" ? null : status })}>Show all customers</a>
        </p>
      )}
    </div>
  );
}
