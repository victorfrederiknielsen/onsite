import { customers } from "../../data";
import { Combobox } from "./Combobox";
import { CurrencyInput } from "./CurrencyInput";
import { type Billing, type Draft, type Errors, total } from "./draft";
import { Field } from "./Field";

const billings: { id: Billing; label: string; text: string }[] = [
  { id: "fixed", label: "Fixed fee", text: "One price for the whole project." },
  { id: "hourly", label: "Time and materials", text: "Bill the hours you work." },
  { id: "retainer", label: "Retainer", text: "A monthly fee for ongoing work." },
];

export function StepBasics({ d, set, errors }: { d: Draft; set: (p: Partial<Draft>) => void; errors: Errors }) {
  const value = total(d);
  return (
    <>
      <fieldset className="group">
        <legend>Project</legend>
        <Field id="name" label="Project name" error={errors.name} hint="Customers see this on invoices.">
          <input
            id="name"
            value={d.name}
            onChange={(e) => set({ name: e.target.value })}
            placeholder="Events website"
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? "name-error" : undefined}
          />
        </Field>
        <Field id="customer" label="Customer" error={errors.customerId}>
          <Combobox
            id="customer"
            options={customers.map((c) => ({ value: c.id, label: c.name, hint: c.city }))}
            value={d.customerId}
            onChange={(v) => set({ customerId: v })}
            placeholder="Search customers"
            invalid={Boolean(errors.customerId)}
          />
        </Field>
      </fieldset>

      <fieldset className="group">
        <legend>Billing</legend>
        <div className="radio-cards horizontal" role="radiogroup" aria-label="How you bill">
          {billings.map((b) => (
            <label key={b.id}>
              <input
                type="radio"
                name="billing"
                value={b.id}
                checked={d.billing === b.id}
                onChange={() => set({ billing: b.id })}
              />
              <span>
                <strong>{b.label}</strong>
                <span className="muted">{b.text}</span>
              </span>
            </label>
          ))}
        </div>

        {d.billing === "fixed" && (
          <Field id="budget" label="Budget" error={errors.budget}>
            <CurrencyInput
              id="budget"
              value={d.budget}
              onChange={(v) => set({ budget: v })}
              invalid={!!errors.budget}
            />
          </Field>
        )}
        {d.billing === "hourly" && (
          <div className="row">
            <Field id="rate" label="Hourly rate" error={errors.rate}>
              <CurrencyInput id="rate" value={d.rate} onChange={(v) => set({ rate: v })} invalid={!!errors.rate} />
            </Field>
            <Field id="hours" label="Estimated hours" error={errors.hours}>
              <input
                id="hours"
                inputMode="numeric"
                value={d.hours}
                onChange={(e) => set({ hours: e.target.value.replace(/\D/g, "") })}
                placeholder="120"
                aria-invalid={errors.hours ? true : undefined}
              />
            </Field>
          </div>
        )}
        {d.billing === "retainer" && (
          <div className="row">
            <Field id="monthly" label="Monthly fee" error={errors.monthly}>
              <CurrencyInput
                id="monthly"
                value={d.monthly}
                onChange={(v) => set({ monthly: v })}
                invalid={!!errors.monthly}
              />
            </Field>
            <Field id="months" label="Term in months" error={errors.months}>
              <input
                id="months"
                type="number"
                min={1}
                max={36}
                value={d.months}
                onChange={(e) => set({ months: e.target.value })}
                aria-invalid={errors.months ? true : undefined}
              />
            </Field>
          </div>
        )}
        {Number.isFinite(value) && value > 0 && (
          <p className="field-hint">
            Project value: {value.toLocaleString("en-US", { style: "currency", currency: "USD" })}
          </p>
        )}
      </fieldset>
    </>
  );
}
