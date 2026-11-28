import { balanceOf, customer, type Invoice, paidOf } from "../../data";
import { href } from "../../router";

const n = (x: number) => x.toFixed(2);

/* Deliberately rough: raw numbers, no currency signs, tight rows. A redesign can fix it. */
export function BreakdownTable({ rows }: { rows: Invoice[] }) {
  const byCustomer = [...new Set(rows.map((i) => i.customerId))].map((id) => {
    const mine = rows.filter((i) => i.customerId === id);
    return {
      id,
      count: mine.length,
      invoiced: mine.reduce((s, i) => s + i.amount, 0),
      collected: mine.reduce((s, i) => s + paidOf(i), 0),
      open: mine.reduce((s, i) => s + balanceOf(i), 0),
    };
  });
  byCustomer.sort((a, b) => b.invoiced - a.invoiced);
  const total = byCustomer.reduce((s, r) => s + r.invoiced, 0);
  return (
    <div className="table-wrap">
      <table className="breakdown">
        <thead>
          <tr>
            <th>customer</th>
            <th>invoices</th>
            <th>invoiced</th>
            <th>collected</th>
            <th>open</th>
            <th>share</th>
          </tr>
        </thead>
        <tbody>
          {byCustomer.map((r) => (
            <tr key={r.id}>
              <td>
                <a href={href("/invoices", { customer: r.id })}>{customer(r.id).name}</a>
              </td>
              <td>{r.count}</td>
              <td>{n(r.invoiced)}</td>
              <td>{n(r.collected)}</td>
              <td>{n(r.open)}</td>
              <td>{total ? ((r.invoiced / total) * 100).toFixed(1) : "0.0"}%</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td>total</td>
            <td>{rows.length}</td>
            <td>{n(total)}</td>
            <td>{n(byCustomer.reduce((s, r) => s + r.collected, 0))}</td>
            <td>{n(byCustomer.reduce((s, r) => s + r.open, 0))}</td>
            <td>100%</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
