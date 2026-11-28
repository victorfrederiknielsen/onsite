// Made-up data for the example app. Every name and number is invented.

export type InvoiceStatus = "paid" | "due" | "overdue" | "draft";

export interface Invoice {
  id: string;
  client: string;
  issued: string;
  due: string;
  amount: number;
  status: InvoiceStatus;
}

export const invoices: Invoice[] = [
  {
    id: "INV-2041",
    client: "Harbor & Pine Architects",
    issued: "2026-10-02",
    due: "2026-11-01",
    amount: 12480,
    status: "paid",
  },
  {
    id: "INV-2042",
    client: "Northwind Bakery Co.",
    issued: "2026-10-09",
    due: "2026-11-08",
    amount: 3260.5,
    status: "overdue",
  },
  {
    id: "INV-2043",
    client: "Lumen Health Clinics",
    issued: "2026-10-15",
    due: "2026-11-14",
    amount: 28900,
    status: "paid",
  },
  {
    id: "INV-2044",
    client: "Okafor Legal LLP",
    issued: "2026-10-21",
    due: "2026-11-20",
    amount: 7450,
    status: "overdue",
  },
  {
    id: "INV-2045",
    client: "Tidewater Outfitters",
    issued: "2026-11-03",
    due: "2026-12-03",
    amount: 1895.75,
    status: "due",
  },
  {
    id: "INV-2046",
    client: "Fjord Analytics AS",
    issued: "2026-11-10",
    due: "2026-12-10",
    amount: 46200,
    status: "due",
  },
  { id: "INV-2047", client: "Brightside Dental", issued: "2026-11-18", due: "2026-12-18", amount: 980, status: "due" },
  {
    id: "INV-2048",
    client: "Copperleaf Studios",
    issued: "2026-11-25",
    due: "2026-12-25",
    amount: 15340,
    status: "draft",
  },
];

export interface Project {
  id: string;
  name: string;
  client: string;
  lead: string;
  budget: number;
  spent: number;
  dueDate: string;
  tags: string[];
}

export const projects: Project[] = [
  {
    id: "p1",
    name: "Brand refresh",
    client: "Copperleaf Studios",
    lead: "Amara Osei",
    budget: 42000,
    spent: 31500,
    dueDate: "2026-12-12",
    tags: ["design", "brand"],
  },
  {
    id: "p2",
    name: "Patient portal",
    client: "Lumen Health Clinics",
    lead: "Jonas Berg",
    budget: 120000,
    spent: 64800,
    dueDate: "2027-02-28",
    tags: ["web", "health"],
  },
  {
    id: "p3",
    name: "Wholesale ordering",
    client: "Northwind Bakery Co.",
    lead: "Priya Raman",
    budget: 38000,
    spent: 39200,
    dueDate: "2026-11-30",
    tags: ["e-commerce"],
  },
  {
    id: "p4",
    name: "Data warehouse",
    client: "Fjord Analytics AS",
    lead: "Lars Eide",
    budget: 95000,
    spent: 22100,
    dueDate: "2027-04-15",
    tags: ["data", "infra"],
  },
  {
    id: "p5",
    name: "Case tracker",
    client: "Okafor Legal LLP",
    lead: "Chidi Okafor",
    budget: 56000,
    spent: 48900,
    dueDate: "2027-01-20",
    tags: ["web", "legal"],
  },
  {
    id: "p6",
    name: "Store locator",
    client: "Tidewater Outfitters",
    lead: "Mia Torres",
    budget: 14000,
    spent: 3900,
    dueDate: "2027-01-08",
    tags: ["maps", "retail"],
  },
];

export const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

export const day = (iso: string) =>
  new Date(iso + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
