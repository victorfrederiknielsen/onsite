// Search over the made-up data, in the browser. Each record becomes one
// result with a title, a subtitle and the text to match.

import {
  customer,
  customers,
  day,
  daysBetween,
  invoices,
  members,
  money,
  project,
  projects,
  TODAY,
  tasks,
} from "../../data";

export type ResultType = "invoices" | "customers" | "projects" | "people" | "tasks";

export const resultTypes: { id: ResultType; label: string }[] = [
  { id: "invoices", label: "Invoices" },
  { id: "customers", label: "Customers" },
  { id: "projects", label: "Projects" },
  { id: "people", label: "People" },
  { id: "tasks", label: "Tasks" },
];

export interface Result {
  id: string;
  type: ResultType;
  title: string;
  subtitle: string;
  href: string;
  /** Such as "overdue"; "" when the record has no status. */
  status: string;
  /** The date that the date filter reads. */
  date: string;
  text: string;
}

const all: Result[] = [
  ...invoices.map((i) => ({
    id: i.id,
    type: "invoices" as const,
    title: `${i.id} · ${customer(i.customerId).name}`,
    subtitle: `${money(i.amount)} · issued ${day(i.issued)}`,
    href: `#/invoices/${i.id}`,
    status: i.status,
    date: i.issued,
    text: [i.id, customer(i.customerId).name, ...i.lines.map((l) => l.description)].join(" "),
  })),
  ...customers.map((c) => ({
    id: c.id,
    type: "customers" as const,
    title: c.name,
    subtitle: `${c.contact} · ${c.city}`,
    href: `#/customers/${c.id}`,
    status: "",
    date: c.since,
    text: [c.name, c.contact, c.city, c.email, c.industry].join(" "),
  })),
  ...projects.map((p) => ({
    id: p.id,
    type: "projects" as const,
    title: p.name,
    subtitle: `${customer(p.customerId).name} · due ${day(p.dueDate)}`,
    href: `#/projects/${p.id}`,
    status: p.spent > p.budget ? "over budget" : "",
    date: p.start,
    text: [p.name, customer(p.customerId).name, p.summary, ...p.tags].join(" "),
  })),
  ...members.map((m) => ({
    id: m.id,
    type: "people" as const,
    title: m.name,
    subtitle: `${m.title} · ${m.email}`,
    href: `#/team/${m.id}`,
    status: m.status,
    date: m.joined,
    text: [m.name, m.title, m.email, m.location].join(" "),
  })),
  ...tasks.map((t) => ({
    id: t.id,
    type: "tasks" as const,
    title: `${t.id} · ${t.title}`,
    subtitle: `${project(t.projectId)?.name} · due ${day(t.due)}`,
    href: `#/projects/${t.projectId}?task=${t.id}`,
    status: t.status === "done" ? "done" : "open",
    date: t.due,
    text: [t.id, t.title, t.description, ...t.tags].join(" "),
  })),
];

export interface SearchFilters {
  types: ResultType[];
  status: string;
  /** "any", or how many days back. */
  within: string;
}

export function search(q: string, f: SearchFilters): Result[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return all.filter((r) => {
    if (f.types.length && !f.types.includes(r.type)) return false;
    if (f.status && r.status !== f.status) return false;
    if (f.within !== "any" && Math.abs(daysBetween(r.date, TODAY)) > Number(f.within)) return false;
    const hay = `${r.title} ${r.subtitle} ${r.text}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** The statuses that the status filter offers. */
export const statuses = ["paid", "due", "overdue", "draft", "open", "done", "active", "away", "over budget"];
