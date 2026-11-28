import { day, type Invoice, money } from "../data";
import { StatusBadge } from "./StatusBadge";

export function InvoiceTable({ rows }: { rows: Invoice[] }) {
  return (
    <table className="table">
      <thead>
        <tr>
          <th>Invoice</th>
          <th>Client</th>
          <th>Issued</th>
          <th>Due</th>
          <th className="num">Amount</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((inv) => (
          <tr key={inv.id}>
            <td className="mono">{inv.id}</td>
            <td>{inv.client}</td>
            <td>{day(inv.issued)}</td>
            <td>{day(inv.due)}</td>
            <td className="num">{money(inv.amount)}</td>
            <td>
              <StatusBadge status={inv.status} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
