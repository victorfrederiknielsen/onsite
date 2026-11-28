// Made-up data for the example app. Every name and number is invented.
// Every page reads from this file, so the same customer, person and total
// show the same everywhere. Totals are computed, never typed twice.

/** The app's "today". It is fixed, so the data never goes stale. */
export const TODAY = "2026-11-28";
/** The app's "now", for "2 hours ago". */
export const NOW = "2026-11-28T14:00:00";

// ─── People ─────────────────────────────────────────────────────────────

export type Role = "Owner" | "Admin" | "Member" | "Viewer";
export type MemberStatus = "active" | "away" | "deactivated";

export interface Member {
  id: string;
  name: string;
  title: string;
  role: Role;
  email: string;
  status: MemberStatus;
  lastActive: string;
  joined: string;
  location: string;
  phone: string;
}

export const members: Member[] = [
  {
    id: "u1",
    name: "Amara Osei",
    title: "Design lead",
    role: "Admin",
    email: "amara@ledgerly.example",
    status: "active",
    lastActive: "2026-11-28T13:42:00",
    joined: "2023-02-06",
    location: "Accra, Ghana",
    phone: "+233 20 555 0142",
  },
  {
    id: "u2",
    name: "Jonas Berg",
    title: "Engineering lead",
    role: "Admin",
    email: "jonas@ledgerly.example",
    status: "active",
    lastActive: "2026-11-28T11:05:00",
    joined: "2022-09-12",
    location: "Stockholm, Sweden",
    phone: "+46 70 555 0119",
  },
  {
    id: "u3",
    name: "Priya Raman",
    title: "Product manager",
    role: "Member",
    email: "priya@ledgerly.example",
    status: "away",
    lastActive: "2026-11-26T17:30:00",
    joined: "2024-01-15",
    location: "Pune, India",
    phone: "+91 98 5550 1734",
  },
  {
    id: "u4",
    name: "Lars Eide",
    title: "Data engineer",
    role: "Member",
    email: "lars@ledgerly.example",
    status: "active",
    lastActive: "2026-11-28T09:18:00",
    joined: "2024-06-03",
    location: "Bergen, Norway",
    phone: "+47 41 55 50 23",
  },
  {
    id: "u5",
    name: "Chidi Eze",
    title: "Senior engineer",
    role: "Member",
    email: "chidi@ledgerly.example",
    status: "active",
    lastActive: "2026-11-27T16:51:00",
    joined: "2023-08-21",
    location: "Lagos, Nigeria",
    phone: "+234 80 5550 6612",
  },
  {
    id: "u6",
    name: "Mia Torres",
    title: "Frontend engineer",
    role: "Member",
    email: "mia@ledgerly.example",
    status: "active",
    lastActive: "2026-11-28T12:20:00",
    joined: "2025-03-10",
    location: "Austin, TX",
    phone: "+1 512 555 0187",
  },
  {
    id: "u7",
    name: "Noor Haddad",
    title: "Account manager",
    role: "Owner",
    email: "noor@ledgerly.example",
    status: "active",
    lastActive: "2026-11-28T13:58:00",
    joined: "2022-04-01",
    location: "Toronto, ON",
    phone: "+1 416 555 0133",
  },
  {
    id: "u8",
    name: "Tomás Silva",
    title: "Bookkeeper",
    role: "Viewer",
    email: "tomas@ledgerly.example",
    status: "away",
    lastActive: "2026-11-21T10:02:00",
    joined: "2025-07-14",
    location: "Lisbon, Portugal",
    phone: "+351 91 555 0148",
  },
  {
    id: "u9",
    name: "Hana Kobayashi",
    title: "Engineer",
    role: "Member",
    email: "hana@ledgerly.example",
    status: "deactivated",
    lastActive: "2026-09-30T18:44:00",
    joined: "2024-10-07",
    location: "Osaka, Japan",
    phone: "+81 90 5550 2210",
  },
];

/** The person who uses the app. */
export const me = members.find((m) => m.id === "u7")!;

export interface Invite {
  email: string;
  role: Role;
  invitedBy: string;
  sent: string;
}

export const invites: Invite[] = [
  { email: "ellen.park@ledgerly.example", role: "Member", invitedBy: "u7", sent: "2026-11-25" },
];

// ─── Customers ──────────────────────────────────────────────────────────

export interface Customer {
  id: string;
  name: string;
  contact: string;
  email: string;
  phone: string;
  city: string;
  terms: number;
  currency: "USD" | "EUR" | "NOK";
  since: string;
  ownerId: string;
  industry: string;
  notes: string;
}

export const customers: Customer[] = [
  {
    id: "c1",
    name: "Harbor & Pine Architects",
    contact: "Elise Marchetti",
    email: "accounts@harborpine.example",
    phone: "+1 503 555 0110",
    city: "Portland, OR",
    terms: 30,
    currency: "USD",
    since: "2024-03-14",
    ownerId: "u7",
    industry: "Architecture",
    notes: "Pays early. Wants one invoice per project phase.",
  },
  {
    id: "c2",
    name: "Northwind Bakery Co.",
    contact: "Sam Whitlock",
    email: "sam@northwindbakery.example",
    phone: "+1 312 555 0168",
    city: "Chicago, IL",
    terms: 14,
    currency: "USD",
    since: "2025-05-02",
    ownerId: "u3",
    industry: "Food & beverage",
    notes: "PO number required on every invoice.",
  },
  {
    id: "c3",
    name: "Lumen Health Clinics",
    contact: "Dr. Ama Mensah",
    email: "finance@lumenhealth.example",
    phone: "+1 617 555 0102",
    city: "Boston, MA",
    terms: 30,
    currency: "USD",
    since: "2023-11-20",
    ownerId: "u7",
    industry: "Healthcare",
    notes: "Invoices go to the finance inbox, with Dr. Mensah in copy.",
  },
  {
    id: "c4",
    name: "Okafor Legal LLP",
    contact: "Grace Okafor",
    email: "grace@okaforlegal.example",
    phone: "+1 404 555 0177",
    city: "Atlanta, GA",
    terms: 30,
    currency: "USD",
    since: "2025-06-30",
    ownerId: "u7",
    industry: "Legal",
    notes: "Paid part of INV-2044. Agreed to pay the rest by December 5.",
  },
  {
    id: "c5",
    name: "Tidewater Outfitters",
    contact: "Rory Callahan",
    email: "rory@tidewater.example",
    phone: "+1 843 555 0125",
    city: "Charleston, SC",
    terms: 30,
    currency: "USD",
    since: "2025-07-18",
    ownerId: "u6",
    industry: "Retail",
    notes: "",
  },
  {
    id: "c6",
    name: "Fjord Analytics AS",
    contact: "Ingrid Solberg",
    email: "faktura@fjordanalytics.example",
    phone: "+47 22 55 50 90",
    city: "Oslo, Norway",
    terms: 60,
    currency: "USD",
    since: "2024-05-08",
    ownerId: "u4",
    industry: "Software",
    notes: "Net 60 by contract. Bills in USD.",
  },
  {
    id: "c7",
    name: "Brightside Dental",
    contact: "Dr. Leah Kim",
    email: "office@brightsidedental.example",
    phone: "+1 720 555 0193",
    city: "Denver, CO",
    terms: 14,
    currency: "USD",
    since: "2025-08-11",
    ownerId: "u7",
    industry: "Healthcare",
    notes: "Small account. Often pays late; a call works better than email.",
  },
  {
    id: "c8",
    name: "Copperleaf Studios",
    contact: "Marcus Bell",
    email: "marcus@copperleaf.example",
    phone: "+1 512 555 0156",
    city: "Austin, TX",
    terms: 30,
    currency: "USD",
    since: "2024-01-09",
    ownerId: "u1",
    industry: "Media",
    notes: "",
  },
  {
    id: "c9",
    name: "Quarry Lane Books",
    contact: "Owen Fairley",
    email: "owen@quarrylane.example",
    phone: "+1 802 555 0131",
    city: "Burlington, VT",
    terms: 30,
    currency: "USD",
    since: "2026-11-24",
    ownerId: "u7",
    industry: "Retail",
    notes: "New this week. No work yet; a website quote is in progress.",
  },
];

// ─── Invoices ───────────────────────────────────────────────────────────

export type InvoiceStatus = "paid" | "due" | "overdue" | "draft";

export interface LineItem {
  description: string;
  qty: number;
  rate: number;
}

export interface Payment {
  date: string;
  amount: number;
  method: "Bank transfer" | "Card" | "Check";
}

export interface Invoice {
  id: string;
  customerId: string;
  projectId: string;
  issued: string;
  due: string;
  status: InvoiceStatus;
  lines: LineItem[];
  payments: Payment[];
  /** The total of the lines. */
  amount: number;
}

type InvoiceInput = Omit<Invoice, "amount">;

const withAmount = (i: InvoiceInput): Invoice => ({
  ...i,
  amount: Math.round(i.lines.reduce((n, l) => n + l.qty * l.rate, 0) * 100) / 100,
});

export const invoices: Invoice[] = (
  [
    {
      id: "INV-2021",
      customerId: "c3",
      projectId: "p2",
      issued: "2026-06-04",
      due: "2026-07-04",
      status: "paid",
      lines: [
        { description: "Discovery workshop", qty: 1, rate: 6400 },
        { description: "UX research, hours", qty: 40, rate: 120 },
      ],
      payments: [{ date: "2026-06-30", amount: 11200, method: "Bank transfer" }],
    },
    {
      id: "INV-2022",
      customerId: "c1",
      projectId: "",
      issued: "2026-06-11",
      due: "2026-07-11",
      status: "paid",
      lines: [{ description: "Site plans portal, phase 1, hours", qty: 60, rate: 130 }],
      payments: [{ date: "2026-07-08", amount: 7800, method: "Card" }],
    },
    {
      id: "INV-2023",
      customerId: "c8",
      projectId: "p1",
      issued: "2026-06-18",
      due: "2026-07-18",
      status: "paid",
      lines: [{ description: "Brand audit", qty: 1, rate: 5200 }],
      payments: [{ date: "2026-07-15", amount: 5200, method: "Bank transfer" }],
    },
    {
      id: "INV-2024",
      customerId: "c6",
      projectId: "p4",
      issued: "2026-06-25",
      due: "2026-08-24",
      status: "paid",
      lines: [{ description: "Data pipeline design, hours", qty: 80, rate: 150 }],
      payments: [{ date: "2026-08-20", amount: 12000, method: "Bank transfer" }],
    },
    {
      id: "INV-2025",
      customerId: "c2",
      projectId: "p3",
      issued: "2026-07-02",
      due: "2026-07-16",
      status: "paid",
      lines: [{ description: "Ordering prototype", qty: 1, rate: 4200 }],
      payments: [{ date: "2026-07-16", amount: 4200, method: "Card" }],
    },
    {
      id: "INV-2026",
      customerId: "c4",
      projectId: "p5",
      issued: "2026-07-09",
      due: "2026-08-08",
      status: "paid",
      lines: [{ description: "Case tracker discovery, hours", qty: 48, rate: 125 }],
      payments: [{ date: "2026-08-05", amount: 6000, method: "Check" }],
    },
    {
      id: "INV-2027",
      customerId: "c3",
      projectId: "p2",
      issued: "2026-07-16",
      due: "2026-08-15",
      status: "paid",
      lines: [{ description: "Patient portal, sprint 1", qty: 1, rate: 18500 }],
      payments: [{ date: "2026-08-14", amount: 18500, method: "Bank transfer" }],
    },
    {
      id: "INV-2028",
      customerId: "c5",
      projectId: "p6",
      issued: "2026-07-23",
      due: "2026-08-22",
      status: "paid",
      lines: [{ description: "Store locator scoping", qty: 1, rate: 2400 }],
      payments: [{ date: "2026-08-29", amount: 2400, method: "Card" }],
    },
    {
      id: "INV-2029",
      customerId: "c1",
      projectId: "",
      issued: "2026-08-06",
      due: "2026-09-05",
      status: "paid",
      lines: [{ description: "Site plans portal, phase 2, hours", qty: 72, rate: 130 }],
      payments: [{ date: "2026-09-02", amount: 9360, method: "Card" }],
    },
    {
      id: "INV-2030",
      customerId: "c6",
      projectId: "p4",
      issued: "2026-08-13",
      due: "2026-10-12",
      status: "paid",
      lines: [{ description: "Warehouse build, milestone 1", qty: 1, rate: 21000 }],
      payments: [{ date: "2026-10-09", amount: 21000, method: "Bank transfer" }],
    },
    {
      id: "INV-2031",
      customerId: "c7",
      projectId: "",
      issued: "2026-08-20",
      due: "2026-09-03",
      status: "paid",
      lines: [{ description: "Booking widget", qty: 1, rate: 1650 }],
      payments: [{ date: "2026-09-03", amount: 1650, method: "Card" }],
    },
    {
      id: "INV-2032",
      customerId: "c8",
      projectId: "p1",
      issued: "2026-08-27",
      due: "2026-09-26",
      status: "paid",
      lines: [{ description: "Logo and identity", qty: 1, rate: 9800 }],
      payments: [{ date: "2026-09-24", amount: 9800, method: "Bank transfer" }],
    },
    {
      id: "INV-2033",
      customerId: "c3",
      projectId: "p2",
      issued: "2026-09-03",
      due: "2026-10-03",
      status: "paid",
      lines: [{ description: "Patient portal, sprint 2", qty: 1, rate: 18500 }],
      payments: [{ date: "2026-10-01", amount: 18500, method: "Bank transfer" }],
    },
    {
      id: "INV-2034",
      customerId: "c4",
      projectId: "p5",
      issued: "2026-09-10",
      due: "2026-10-10",
      status: "paid",
      lines: [{ description: "Case tracker build, part 1, hours", qty: 112, rate: 125 }],
      payments: [{ date: "2026-10-14", amount: 14000, method: "Check" }],
    },
    {
      id: "INV-2035",
      customerId: "c2",
      projectId: "p3",
      issued: "2026-09-17",
      due: "2026-10-01",
      status: "paid",
      lines: [{ description: "Wholesale catalog", qty: 1, rate: 6800 }],
      payments: [{ date: "2026-10-06", amount: 6800, method: "Card" }],
    },
    {
      id: "INV-2036",
      customerId: "c7",
      projectId: "",
      issued: "2026-09-24",
      due: "2026-10-08",
      status: "overdue",
      lines: [
        { description: "Booking widget support, hours", qty: 6, rate: 110 },
        { description: "Hosting, Q4", qty: 1, rate: 240 },
      ],
      payments: [],
    },
    {
      id: "INV-2041",
      customerId: "c1",
      projectId: "",
      issued: "2026-10-02",
      due: "2026-11-01",
      status: "paid",
      lines: [{ description: "Site plans portal, phase 3, hours", qty: 96, rate: 130 }],
      payments: [{ date: "2026-10-30", amount: 12480, method: "Card" }],
    },
    {
      id: "INV-2042",
      customerId: "c2",
      projectId: "p3",
      issued: "2026-10-09",
      due: "2026-11-08",
      status: "overdue",
      lines: [
        { description: "Order form fixes, hours", qty: 18, rate: 145 },
        { description: "Payment gateway setup", qty: 1, rate: 650.5 },
      ],
      payments: [],
    },
    {
      id: "INV-2043",
      customerId: "c3",
      projectId: "p2",
      issued: "2026-10-15",
      due: "2026-11-14",
      status: "paid",
      lines: [
        { description: "Patient portal, sprint 3", qty: 1, rate: 18500 },
        { description: "Accessibility audit", qty: 1, rate: 10400 },
      ],
      payments: [{ date: "2026-11-12", amount: 28900, method: "Bank transfer" }],
    },
    {
      id: "INV-2044",
      customerId: "c4",
      projectId: "p5",
      issued: "2026-10-21",
      due: "2026-11-20",
      status: "overdue",
      lines: [
        { description: "Case tracker build, part 2, hours", qty: 52, rate: 125 },
        { description: "Data migration", qty: 1, rate: 950 },
      ],
      payments: [{ date: "2026-11-15", amount: 2000, method: "Check" }],
    },
    {
      id: "INV-2045",
      customerId: "c5",
      projectId: "p6",
      issued: "2026-11-03",
      due: "2026-12-03",
      status: "due",
      lines: [
        { description: "Store locator build, hours", qty: 14, rate: 125 },
        { description: "Map API usage", qty: 1, rate: 145.75 },
      ],
      payments: [],
    },
    {
      id: "INV-2046",
      customerId: "c6",
      projectId: "p4",
      issued: "2026-11-10",
      due: "2026-12-10",
      status: "due",
      lines: [
        { description: "Warehouse build, milestone 2", qty: 1, rate: 38000 },
        { description: "Reporting dashboards", qty: 1, rate: 8200 },
      ],
      payments: [],
    },
    {
      id: "INV-2047",
      customerId: "c7",
      projectId: "",
      issued: "2026-11-18",
      due: "2026-12-18",
      status: "due",
      lines: [
        { description: "Hosting, Q1 2027", qty: 1, rate: 240 },
        { description: "Content updates, hours", qty: 8, rate: 92.5 },
      ],
      payments: [],
    },
    {
      id: "INV-2048",
      customerId: "c8",
      projectId: "p1",
      issued: "2026-11-25",
      due: "2026-12-25",
      status: "draft",
      lines: [
        { description: "Brand refresh, final delivery", qty: 1, rate: 12500 },
        { description: "Print-ready files", qty: 1, rate: 2840 },
      ],
      payments: [],
    },
  ] satisfies InvoiceInput[]
).map(withAmount);

// ─── Projects and tasks ─────────────────────────────────────────────────

export interface Project {
  id: string;
  name: string;
  customerId: string;
  leadId: string;
  teamIds: string[];
  budget: number;
  spent: number;
  start: string;
  dueDate: string;
  tags: string[];
  summary: string;
}

export const projects: Project[] = [
  {
    id: "p1",
    name: "Brand refresh",
    customerId: "c8",
    leadId: "u1",
    teamIds: ["u1", "u6"],
    budget: 42000,
    spent: 31500,
    start: "2026-06-01",
    dueDate: "2026-12-12",
    tags: ["design", "brand"],
    summary: "A new logo, type and color system for Copperleaf, with print and web files.",
  },
  {
    id: "p2",
    name: "Patient portal",
    customerId: "c3",
    leadId: "u2",
    teamIds: ["u2", "u6", "u3", "u1"],
    budget: 120000,
    spent: 64800,
    start: "2026-06-02",
    dueDate: "2027-02-28",
    tags: ["web", "health"],
    summary: "Appointments, test results and messages for Lumen's patients, on web and mobile.",
  },
  {
    id: "p3",
    name: "Wholesale ordering",
    customerId: "c2",
    leadId: "u3",
    teamIds: ["u3", "u2"],
    budget: 38000,
    spent: 39200,
    start: "2026-07-01",
    dueDate: "2026-11-30",
    tags: ["e-commerce"],
    summary: "An order form for cafés that buy bread in bulk, with standing orders and invoices.",
  },
  {
    id: "p4",
    name: "Data warehouse",
    customerId: "c6",
    leadId: "u4",
    teamIds: ["u4", "u2"],
    budget: 95000,
    spent: 22100,
    start: "2026-06-20",
    dueDate: "2027-04-15",
    tags: ["data", "infra"],
    summary: "One warehouse for Fjord's product events, with daily models and dashboards.",
  },
  {
    id: "p5",
    name: "Case tracker",
    customerId: "c4",
    leadId: "u5",
    teamIds: ["u5", "u6"],
    budget: 56000,
    spent: 48900,
    start: "2026-07-06",
    dueDate: "2027-01-20",
    tags: ["web", "legal"],
    summary: "A case and deadline tracker for Okafor Legal's attorneys and paralegals.",
  },
  {
    id: "p6",
    name: "Store locator",
    customerId: "c5",
    leadId: "u6",
    teamIds: ["u6"],
    budget: 14000,
    spent: 3900,
    start: "2026-07-20",
    dueDate: "2027-01-08",
    tags: ["maps", "retail"],
    summary: "A map of Tidewater's stores with opening hours, stock and directions.",
  },
];

export type TaskStatus = "backlog" | "progress" | "review" | "done";
export type Priority = "low" | "medium" | "high" | "urgent";

export const taskColumns: { id: TaskStatus; label: string }[] = [
  { id: "backlog", label: "Backlog" },
  { id: "progress", label: "In progress" },
  { id: "review", label: "In review" },
  { id: "done", label: "Done" },
];

export interface Task {
  id: string;
  projectId: string;
  title: string;
  status: TaskStatus;
  priority: Priority;
  assigneeId: string;
  due: string;
  tags: string[];
  description: string;
  checklist: { text: string; done: boolean }[];
  comments: { authorId: string; at: string; text: string }[];
}

export const tasks: Task[] = [
  {
    id: "T-101",
    projectId: "p2",
    title: "Appointment booking flow",
    status: "progress",
    priority: "high",
    assigneeId: "u6",
    due: "2026-12-04",
    tags: ["frontend"],
    description: "Patients pick a clinic, a doctor and a time. Show the next three free times first.",
    checklist: [
      { text: "Clinic picker", done: true },
      { text: "Time slots from the API", done: true },
      { text: "Confirmation email", done: false },
    ],
    comments: [
      { authorId: "u2", at: "2026-11-27T10:15:00", text: "The slots API is on staging now." },
      { authorId: "u6", at: "2026-11-27T15:40:00", text: "Thanks. Wiring it up today." },
    ],
  },
  {
    id: "T-102",
    projectId: "p2",
    title: "Test results page",
    status: "review",
    priority: "medium",
    assigneeId: "u2",
    due: "2026-11-30",
    tags: ["frontend", "api"],
    description: "List results by date. A doctor's note shows under each result.",
    checklist: [
      { text: "Results list", done: true },
      { text: "PDF download", done: true },
    ],
    comments: [
      { authorId: "u3", at: "2026-11-28T09:02:00", text: "Looks good on mobile. One nit on the empty state." },
    ],
  },
  {
    id: "T-103",
    projectId: "p2",
    title: "Accessibility fixes from the audit",
    status: "backlog",
    priority: "high",
    assigneeId: "u1",
    due: "2026-12-15",
    tags: ["a11y"],
    description: "Fix the 14 issues from the October audit. Color contrast first.",
    checklist: [
      { text: "Contrast", done: false },
      { text: "Focus order", done: false },
      { text: "Form labels", done: false },
    ],
    comments: [],
  },
  {
    id: "T-104",
    projectId: "p2",
    title: "Secure messages to doctors",
    status: "backlog",
    priority: "medium",
    assigneeId: "u3",
    due: "2027-01-12",
    tags: ["product"],
    description: "Write the spec: who can message whom, and how fast a clinic must reply.",
    checklist: [],
    comments: [],
  },
  {
    id: "T-105",
    projectId: "p1",
    title: "Final logo files",
    status: "review",
    priority: "urgent",
    assigneeId: "u1",
    due: "2026-12-01",
    tags: ["design"],
    description: "Export the logo in SVG, PNG and PDF, in color and one-color versions.",
    checklist: [
      { text: "SVG and PNG", done: true },
      { text: "One-color versions", done: true },
      { text: "Print PDF", done: false },
    ],
    comments: [{ authorId: "u7", at: "2026-11-26T14:10:00", text: "Marcus wants the files by Monday." }],
  },
  {
    id: "T-106",
    projectId: "p1",
    title: "Brand guidelines site",
    status: "progress",
    priority: "medium",
    assigneeId: "u6",
    due: "2026-12-10",
    tags: ["web", "design"],
    description: "A small site with the logo rules, colors, type and downloads.",
    checklist: [{ text: "Pages", done: true }],
    comments: [],
  },
  {
    id: "T-107",
    projectId: "p3",
    title: "Standing orders",
    status: "progress",
    priority: "urgent",
    assigneeId: "u2",
    due: "2026-11-30",
    tags: ["backend"],
    description: "Cafés repeat an order every week. Skip a week from the order page.",
    checklist: [
      { text: "Schedule model", done: true },
      { text: "Skip a week", done: false },
    ],
    comments: [{ authorId: "u3", at: "2026-11-25T11:00:00", text: "This is over budget. Keep it small." }],
  },
  {
    id: "T-108",
    projectId: "p3",
    title: "Handover to Northwind",
    status: "backlog",
    priority: "high",
    assigneeId: "u3",
    due: "2026-11-30",
    tags: ["product"],
    description: "Train Sam's team and hand over the admin accounts.",
    checklist: [],
    comments: [],
  },
  {
    id: "T-109",
    projectId: "p4",
    title: "Daily event models",
    status: "progress",
    priority: "medium",
    assigneeId: "u4",
    due: "2026-12-18",
    tags: ["data"],
    description: "Model sessions, signups and churn from the raw events, once a day.",
    checklist: [
      { text: "Sessions", done: true },
      { text: "Signups", done: false },
      { text: "Churn", done: false },
    ],
    comments: [],
  },
  {
    id: "T-110",
    projectId: "p4",
    title: "Warehouse access for analysts",
    status: "done",
    priority: "low",
    assigneeId: "u2",
    due: "2026-11-20",
    tags: ["infra"],
    description: "Read-only roles for Fjord's three analysts.",
    checklist: [{ text: "Roles", done: true }],
    comments: [],
  },
  {
    id: "T-111",
    projectId: "p5",
    title: "Deadline reminders",
    status: "progress",
    priority: "high",
    assigneeId: "u5",
    due: "2026-12-06",
    tags: ["backend"],
    description: "Email the attorney 7 days and 1 day before a court deadline.",
    checklist: [
      { text: "Reminder job", done: true },
      { text: "Email template", done: false },
    ],
    comments: [],
  },
  {
    id: "T-112",
    projectId: "p5",
    title: "Case search",
    status: "review",
    priority: "medium",
    assigneeId: "u6",
    due: "2026-12-02",
    tags: ["frontend"],
    description: "Search cases by client, number and judge.",
    checklist: [],
    comments: [],
  },
  {
    id: "T-113",
    projectId: "p5",
    title: "Import old cases",
    status: "done",
    priority: "medium",
    assigneeId: "u5",
    due: "2026-11-14",
    tags: ["data"],
    description: "Import 1,240 cases from the old spreadsheet.",
    checklist: [{ text: "Import", done: true }],
    comments: [],
  },
  {
    id: "T-114",
    projectId: "p6",
    title: "Store hours from the POS",
    status: "backlog",
    priority: "low",
    assigneeId: "u6",
    due: "2026-12-20",
    tags: ["api"],
    description: "Read each store's opening hours from the point-of-sale system.",
    checklist: [],
    comments: [],
  },
  {
    id: "T-115",
    projectId: "p3",
    title: "Chase INV-2042 with Sam",
    status: "progress",
    priority: "high",
    assigneeId: "u7",
    due: "2026-11-29",
    tags: ["billing"],
    description: "INV-2042 is 20 days overdue. Call Sam and agree on a date.",
    checklist: [
      { text: "Email reminder", done: true },
      { text: "Phone call", done: false },
    ],
    comments: [],
  },
  {
    id: "T-116",
    projectId: "p5",
    title: "Payment plan for INV-2044",
    status: "review",
    priority: "medium",
    assigneeId: "u7",
    due: "2026-12-05",
    tags: ["billing"],
    description: "Grace paid $2,000. Confirm the date for the rest in writing.",
    checklist: [{ text: "Draft the email", done: true }],
    comments: [],
  },
  {
    id: "T-117",
    projectId: "p1",
    title: "Send the final invoice",
    status: "backlog",
    priority: "medium",
    assigneeId: "u7",
    due: "2026-12-12",
    tags: ["billing"],
    description: "Send INV-2048 when Marcus approves the final files.",
    checklist: [],
    comments: [],
  },
];

// ─── Activity and messages ──────────────────────────────────────────────

export type ActivityKind = "payment" | "sent" | "viewed" | "comment" | "task" | "customer" | "reminder" | "overdue";

export interface Activity {
  id: string;
  at: string;
  kind: ActivityKind;
  actorId: string;
  text: string;
  /** The record it is about, as a hash route. */
  href: string;
  customerId: string;
}

export const activity: Activity[] = [
  {
    id: "a1",
    at: "2026-11-28T13:20:00",
    kind: "comment",
    actorId: "u3",
    text: "commented on Test results page",
    href: "#/projects/p2?task=T-102",
    customerId: "c3",
  },
  {
    id: "a2",
    at: "2026-11-28T10:05:00",
    kind: "viewed",
    actorId: "",
    text: "Fjord Analytics AS viewed INV-2046",
    href: "#/invoices/INV-2046",
    customerId: "c6",
  },
  {
    id: "a3",
    at: "2026-11-27T16:30:00",
    kind: "reminder",
    actorId: "u7",
    text: "sent a reminder for INV-2042",
    href: "#/invoices/INV-2042",
    customerId: "c2",
  },
  {
    id: "a4",
    at: "2026-11-25T09:40:00",
    kind: "sent",
    actorId: "u7",
    text: "drafted INV-2048 for Copperleaf Studios",
    href: "#/invoices/INV-2048",
    customerId: "c8",
  },
  {
    id: "a5",
    at: "2026-11-24T15:12:00",
    kind: "customer",
    actorId: "u7",
    text: "added Quarry Lane Books as a customer",
    href: "#/customers/c9",
    customerId: "c9",
  },
  {
    id: "a6",
    at: "2026-11-21T08:00:00",
    kind: "overdue",
    actorId: "",
    text: "INV-2044 is overdue",
    href: "#/invoices/INV-2044",
    customerId: "c4",
  },
  {
    id: "a7",
    at: "2026-11-20T17:45:00",
    kind: "task",
    actorId: "u2",
    text: "finished Warehouse access for analysts",
    href: "#/projects/p4?task=T-110",
    customerId: "c6",
  },
  {
    id: "a8",
    at: "2026-11-18T11:30:00",
    kind: "sent",
    actorId: "u7",
    text: "sent INV-2047 to Brightside Dental",
    href: "#/invoices/INV-2047",
    customerId: "c7",
  },
  {
    id: "a9",
    at: "2026-11-15T14:22:00",
    kind: "payment",
    actorId: "",
    text: "Okafor Legal LLP paid $2,000.00 of INV-2044",
    href: "#/invoices/INV-2044",
    customerId: "c4",
  },
  {
    id: "a10",
    at: "2026-11-12T10:02:00",
    kind: "payment",
    actorId: "",
    text: "Lumen Health Clinics paid INV-2043 in full",
    href: "#/invoices/INV-2043",
    customerId: "c3",
  },
  {
    id: "a11",
    at: "2026-11-10T09:15:00",
    kind: "sent",
    actorId: "u4",
    text: "sent INV-2046 to Fjord Analytics AS",
    href: "#/invoices/INV-2046",
    customerId: "c6",
  },
  {
    id: "a12",
    at: "2026-11-09T08:00:00",
    kind: "overdue",
    actorId: "",
    text: "INV-2042 is overdue",
    href: "#/invoices/INV-2042",
    customerId: "c2",
  },
  {
    id: "a13",
    at: "2026-11-03T13:48:00",
    kind: "sent",
    actorId: "u6",
    text: "sent INV-2045 to Tidewater Outfitters",
    href: "#/invoices/INV-2045",
    customerId: "c5",
  },
  {
    id: "a14",
    at: "2026-10-30T16:20:00",
    kind: "payment",
    actorId: "",
    text: "Harbor & Pine Architects paid INV-2041 in full",
    href: "#/invoices/INV-2041",
    customerId: "c1",
  },
];

export type MessageLabel = "billing" | "project" | "support";

export interface Message {
  id: string;
  customerId: string;
  from: string;
  subject: string;
  at: string;
  unread: boolean;
  label: MessageLabel;
  body: string[];
  /** A record that the message is about, as a hash route, or "". */
  href: string;
}

export const messages: Message[] = [
  {
    id: "m1",
    customerId: "c4",
    from: "Grace Okafor",
    subject: "Re: INV-2044 payment plan",
    at: "2026-11-28T12:41:00",
    unread: true,
    label: "billing",
    body: [
      "Hi Noor,",
      "Thanks for the call this morning. We can pay the remaining $5,450.00 by December 5. Could you send a short note that confirms the date for our files?",
      "Best,\nGrace",
    ],
    href: "#/invoices/INV-2044",
  },
  {
    id: "m2",
    customerId: "c6",
    from: "Ingrid Solberg",
    subject: "Question about milestone 2",
    at: "2026-11-28T10:12:00",
    unread: true,
    label: "billing",
    body: [
      "Hello,",
      "We received INV-2046. Our finance team asks whether the reporting dashboards are part of milestone 2 or a separate order. Can you split them into two lines on the next invoice?",
      "Thank you,\nIngrid",
    ],
    href: "#/invoices/INV-2046",
  },
  {
    id: "m3",
    customerId: "c3",
    from: "Dr. Ama Mensah",
    subject: "Booking flow feedback from our front desk",
    at: "2026-11-27T18:03:00",
    unread: true,
    label: "project",
    body: [
      "Hi team,",
      "Our front desk tried the booking flow on staging. They love the next-three-times idea. One request: patients should see which doctor speaks which language.",
      "Ama",
    ],
    href: "#/projects/p2?task=T-101",
  },
  {
    id: "m4",
    customerId: "c2",
    from: "Sam Whitlock",
    subject: "Re: Reminder for INV-2042",
    at: "2026-11-27T17:20:00",
    unread: false,
    label: "billing",
    body: [
      "Noor,",
      "Sorry for the delay. Our accountant is out this week. I'll make sure it's paid when she's back on Monday.",
      "Sam",
    ],
    href: "#/invoices/INV-2042",
  },
  {
    id: "m5",
    customerId: "c8",
    from: "Marcus Bell",
    subject: "Final logo: one more color version?",
    at: "2026-11-26T11:47:00",
    unread: false,
    label: "project",
    body: [
      "Hey Amara and Noor,",
      "The files look great. Could we also get the logo in our new copper color on black? Happy to approve the final invoice after that.",
      "Marcus",
    ],
    href: "#/projects/p1?task=T-105",
  },
  {
    id: "m6",
    customerId: "c9",
    from: "Owen Fairley",
    subject: "Website quote",
    at: "2026-11-24T16:05:00",
    unread: false,
    label: "project",
    body: [
      "Hi Noor,",
      "Great to meet you. As discussed, we need a simple site with our events calendar and a newsletter sign-up. Our budget is around $8,000.",
      "Owen",
    ],
    href: "#/customers/c9",
  },
  {
    id: "m7",
    customerId: "c7",
    from: "Dr. Leah Kim",
    subject: "Can't log in to the booking admin",
    at: "2026-11-22T09:31:00",
    unread: false,
    label: "support",
    body: [
      "Hello,",
      "Our new receptionist can't log in to the booking admin. Can you add her? Her email is front@brightsidedental.example.",
      "Leah",
    ],
    href: "#/customers/c7",
  },
  {
    id: "m8",
    customerId: "c5",
    from: "Rory Callahan",
    subject: "Store hours for the holidays",
    at: "2026-11-19T14:58:00",
    unread: false,
    label: "project",
    body: [
      "Hi Mia,",
      "Our stores have special hours over the holidays. Will the locator read them from the POS, or do we enter them by hand?",
      "Rory",
    ],
    href: "#/projects/p6?task=T-114",
  },
];

// ─── Lookups ────────────────────────────────────────────────────────────

const byId = <T extends { id: string }>(xs: T[]) => new Map(xs.map((x) => [x.id, x]));
const customerMap = byId(customers);
const memberMap = byId(members);
const projectMap = byId(projects);

/** A customer by ID. Throws for an unknown ID, so a typo in the data shows at once. */
export const customer = (id: string): Customer => {
  const c = customerMap.get(id);
  if (!c) throw new Error(`No customer ${id}`);
  return c;
};
export const member = (id: string): Member | undefined => memberMap.get(id);
export const project = (id: string): Project | undefined => projectMap.get(id);
export const findCustomer = (id: string) => customerMap.get(id);
export const findInvoice = (id: string) => invoices.find((i) => i.id === id);
export const findTask = (id: string) => tasks.find((t) => t.id === id);

// ─── Money and totals ───────────────────────────────────────────────────

export const paidOf = (i: Invoice) => i.payments.reduce((n, p) => n + p.amount, 0);
/** What the customer still owes on an invoice. A draft owes nothing yet. */
export const balanceOf = (i: Invoice) => (i.status === "draft" ? 0 : Math.round((i.amount - paidOf(i)) * 100) / 100);
export const sum = (xs: number[]) => Math.round(xs.reduce((n, x) => n + x, 0) * 100) / 100;

export const openInvoices = () => invoices.filter((i) => i.status === "due" || i.status === "overdue");
export const overdueInvoices = () => invoices.filter((i) => i.status === "overdue");
export const outstanding = () => sum(openInvoices().map(balanceOf));
export const overdueTotal = () => sum(overdueInvoices().map(balanceOf));

export interface MonthTotal {
  /** Such as 2026-09. */
  month: string;
  label: string;
  invoiced: number;
  collected: number;
}

/** The months that the data covers, oldest first. */
export const months = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];

export const monthLabel = (m: string) =>
  new Date(`${m}-01T00:00:00`).toLocaleDateString("en-US", { month: "short", year: "numeric" });
export const shortMonth = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-US", { month: "short" });

/** Invoiced (by issue date, drafts left out) and collected (by payment date) per month. */
export function monthTotals(list: Invoice[] = invoices, span: string[] = months): MonthTotal[] {
  return span.map((month) => ({
    month,
    label: shortMonth(month),
    invoiced: sum(list.filter((i) => i.status !== "draft" && i.issued.startsWith(month)).map((i) => i.amount)),
    collected: sum(
      list
        .flatMap((i) => i.payments)
        .filter((p) => p.date.startsWith(month))
        .map((p) => p.amount),
    ),
  }));
}

export const collectedIn = (month: string) => monthTotals().find((m) => m.month === month)?.collected ?? 0;

// ─── Formats ────────────────────────────────────────────────────────────

export const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

export const wholeMoney = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

export const day = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

export const shortDay = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

export const time = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

/** Whole days from a to b. */
export const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(`${b.slice(0, 10)}T00:00:00`) - Date.parse(`${a.slice(0, 10)}T00:00:00`)) / 86_400_000);

/** "Just now", "3 hours ago", "Yesterday", "4 days ago", or the date. */
export function ago(iso: string): string {
  const minutes = Math.round((Date.parse(NOW) - Date.parse(iso)) / 60_000);
  if (minutes < 2) return "Just now";
  if (minutes < 60) return `${minutes} minutes ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24 && iso.slice(0, 10) === TODAY) return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  const days = daysBetween(iso, TODAY);
  if (days <= 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return day(iso);
}

export const initials = (name: string) =>
  name
    .replace(/^Dr\.\s+/, "")
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
