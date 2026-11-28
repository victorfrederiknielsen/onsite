import type { Priority } from "../../data";

const labels: Record<Priority, string> = { low: "Low", medium: "Medium", high: "High", urgent: "Urgent" };

export function PriorityTag({ priority }: { priority: Priority }) {
  return <span className={`priority priority-${priority}`}>{labels[priority]}</span>;
}
