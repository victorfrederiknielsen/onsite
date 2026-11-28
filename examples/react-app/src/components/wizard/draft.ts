// The new-project form's state and its checks. Plain data, so each step
// stays a small component.

import { daysBetween, TODAY } from "../../data";

export type Billing = "fixed" | "hourly" | "retainer";

export interface Draft {
  name: string;
  customerId: string;
  billing: Billing;
  budget: string;
  rate: string;
  hours: string;
  monthly: string;
  months: string;
  start: string;
  due: string;
  leadId: string;
  teamIds: string[];
  files: string[];
  notes: string;
  notify: boolean;
  clientEmail: string;
}

export const emptyDraft: Draft = {
  name: "",
  customerId: "",
  billing: "fixed",
  budget: "",
  rate: "",
  hours: "",
  monthly: "",
  months: "6",
  start: TODAY,
  due: "",
  leadId: "",
  teamIds: [],
  files: [],
  notes: "",
  notify: false,
  clientEmail: "",
};

export type Errors = Partial<Record<keyof Draft, string>>;

/** "12,500.50" → 12500.5; "" or junk → NaN. */
export const amount = (s: string) => (s.trim() ? Number(s.replace(/[,\s$]/g, "")) : Number.NaN);

const positive = (s: string, what: string) => (amount(s) > 0 ? undefined : `Enter ${what} above zero.`);

/** The errors of one step. Step numbers start at 0. */
export function check(step: number, d: Draft): Errors {
  const e: Errors = {};
  if (step === 0) {
    if (d.name.trim().length < 3) e.name = "Give the project a name of 3 characters or more.";
    if (!d.customerId) e.customerId = "Choose the customer the project is for.";
    if (d.billing === "fixed") e.budget = positive(d.budget, "a budget");
    if (d.billing === "hourly") {
      e.rate = positive(d.rate, "an hourly rate");
      e.hours = positive(d.hours, "the estimated hours");
    }
    if (d.billing === "retainer") {
      e.monthly = positive(d.monthly, "a monthly fee");
      const m = Number(d.months);
      if (!Number.isInteger(m) || m < 1 || m > 36) e.months = "Enter a term from 1 to 36 months.";
    }
  }
  if (step === 1) {
    if (!d.start) e.start = "Choose a start date.";
    if (!d.due) e.due = "Choose a due date.";
    else if (d.start && daysBetween(d.start, d.due) < 7)
      e.due = "The due date must be at least a week after the start.";
    if (!d.leadId) e.leadId = "Choose who leads the project.";
  }
  if (step === 2 && d.notify && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.clientEmail.trim()))
    e.clientEmail = "Enter the client's email address, or turn off the welcome email.";
  for (const k of Object.keys(e) as (keyof Draft)[]) if (!e[k]) delete e[k];
  return e;
}

/** The project's value for the summary. */
export function total(d: Draft): number {
  if (d.billing === "fixed") return amount(d.budget);
  if (d.billing === "hourly") return amount(d.rate) * amount(d.hours);
  return amount(d.monthly) * Number(d.months);
}
