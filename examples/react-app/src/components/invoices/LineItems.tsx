import { type LineItem, money } from "../../data";

export function LineItems({ lines, paid }: { lines: LineItem[]; paid: number }) {
  const total = lines.reduce((n, l) => n + l.qty * l.rate, 0);
  return (
    <div className="table-wrap">
      <table className="lines">
        <thead>
          <tr>
            <th>Description</th>
            <th className="num">Qty</th>
            <th className="num">Rate</th>
            <th className="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.description}>
              <td>{l.description}</td>
              <td className="num">{l.qty}</td>
              <td className="num">{money(l.rate)}</td>
              <td className="num">{money(l.qty * l.rate)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={3}>Total</td>
            <td className="num">{money(total)}</td>
          </tr>
          <tr>
            <td colSpan={3}>Paid</td>
            <td className="num">−{money(paid)}</td>
          </tr>
          <tr className="balance-row">
            <td colSpan={3}>Balance due</td>
            <td className="num">{money(Math.max(total - paid, 0))}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
