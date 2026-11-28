import type { InvoiceStatus } from "../data";

const labels: Record<InvoiceStatus, string> = { paid: "Paid", due: "Due", overdue: "Overdue", draft: "Draft" };

export function StatusBadge({ status }: { status: InvoiceStatus }) {
  return <span className={`badge badge-${status}`}>{labels[status]}</span>;
}
