import { balanceOf, type Customer, invoices, member, money } from "../../data";
import { Avatar } from "../ui/Avatar";

export function CustomerRow({ customer: c }: { customer: Customer }) {
  const mine = invoices.filter((i) => i.customerId === c.id);
  const owed = mine.reduce((n, i) => n + (i.status === "due" || i.status === "overdue" ? balanceOf(i) : 0), 0);
  const late = mine.some((i) => i.status === "overdue");
  const owner = member(c.ownerId);
  return (
    <tr>
      <td>
        <a className="customer-cell" href={`#/customers/${c.id}`}>
          <Avatar name={c.name} size={32} />
          <span>
            <strong>{c.name}</strong>
            <span className="muted">{c.contact}</span>
          </span>
        </a>
      </td>
      <td>{c.city}</td>
      <td>{c.industry}</td>
      <td className="num">{mine.length}</td>
      <td className={late ? "num owed late" : "num"}>{owed ? money(owed) : "—"}</td>
      <td>{owner && <a href={`#/team/${owner.id}`}>{owner.name}</a>}</td>
    </tr>
  );
}
