import { useState } from "react";

import { CustomerRow } from "../components/customers/CustomerRow";
import { EmptyState } from "../components/ui/EmptyState";
import { customers } from "../data";

export function CustomerList() {
  const [filter, setFilter] = useState("");
  const q = filter.trim().toLowerCase();
  const rows = customers.filter((c) => !q || `${c.name} ${c.contact} ${c.city}`.toLowerCase().includes(q));
  return (
    <>
      <header className="page-head">
        <div>
          <h1>Customers</h1>
          <p className="muted">{customers.length} customers</p>
        </div>
        <a className="button-link" href="#/customers/new">
          New customer
        </a>
      </header>
      <div className="toolbar">
        <input
          className="input"
          type="search"
          placeholder="Filter by name, contact or city"
          aria-label="Filter customers"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>
      {rows.length === 0 ? (
        <EmptyState
          title="No customers match"
          action={
            <button type="button" onClick={() => setFilter("")}>
              Clear the filter
            </button>
          }
        >
          Nothing matches “{filter}”.
        </EmptyState>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Customer</th>
                <th>City</th>
                <th>Industry</th>
                <th className="num">Invoices</th>
                <th className="num">Owes</th>
                <th>Owner</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <CustomerRow key={c.id} customer={c} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
