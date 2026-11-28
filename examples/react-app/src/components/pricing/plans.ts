export interface Plan {
  id: string;
  name: string;
  /** Per seat, per month, billed monthly. */
  monthly: number;
  blurb: string;
  features: string[];
  current?: boolean;
  popular?: boolean;
}

export const plans: Plan[] = [
  {
    id: "starter",
    name: "Starter",
    monthly: 12,
    blurb: "For freelancers who send a few invoices a month.",
    features: ["Up to 3 seats", "25 invoices a month", "Card payments", "Email support"],
  },
  {
    id: "growth",
    name: "Growth",
    monthly: 29,
    blurb: "For studios with projects, a team and recurring work.",
    features: ["Up to 25 seats", "Unlimited invoices", "Projects and tasks", "Reports", "Integrations"],
    current: true,
    popular: true,
  },
  {
    id: "scale",
    name: "Scale",
    monthly: 59,
    blurb: "For agencies that need control, audits and support.",
    features: ["Unlimited seats", "Approvals", "Single sign-on", "Audit log", "A named support contact"],
  },
];

/** Yearly billing takes 20% off. */
export const YEARLY_OFF = 0.2;

export const comparison: { feature: string; values: (string | boolean)[] }[] = [
  { feature: "Seats", values: ["3", "25", "Unlimited"] },
  { feature: "Invoices a month", values: ["25", "Unlimited", "Unlimited"] },
  { feature: "Card and bank payments", values: [true, true, true] },
  { feature: "Automatic reminders", values: [false, true, true] },
  { feature: "Projects and tasks", values: [false, true, true] },
  { feature: "Reports", values: ["Basic", "Full", "Full"] },
  { feature: "Integrations", values: ["Stripe only", "All", "All"] },
  { feature: "Approvals", values: [false, false, true] },
  { feature: "Single sign-on", values: [false, false, true] },
  { feature: "Support", values: ["Email", "Email and chat", "Named contact"] },
];

export const faqs = [
  {
    q: "Can I change plans later?",
    a: "Yes. Upgrades start at once and we charge the difference for the rest of the period. Downgrades start at the next renewal.",
  },
  {
    q: "What counts as a seat?",
    a: "Each person who can sign in. Customers who only view and pay invoices are free.",
  },
  {
    q: "How does yearly billing work?",
    a: "You pay for 12 months up front and save 20%. You can add seats at any time; we charge them for the months left.",
  },
  {
    q: "Do you take a fee on payments?",
    a: "No. Your payment provider charges its usual fees; Ledgerly adds nothing.",
  },
];
