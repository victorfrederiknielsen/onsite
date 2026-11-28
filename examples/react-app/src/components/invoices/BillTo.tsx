import type { Customer } from "../../data";

export function BillTo({ customer }: { customer: Customer }) {
  return (
    <div className="bill-to">
      <span className="eyebrow">Bill to</span>
      <a className="bill-name" href={`#/customers/${customer.id}`}>
        {customer.name}
      </a>
      <span>{customer.contact}</span>
      <span className="muted">{customer.email}</span>
      <span className="muted">{customer.city}</span>
    </div>
  );
}
