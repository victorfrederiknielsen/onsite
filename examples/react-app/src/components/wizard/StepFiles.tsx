import { findCustomer } from "../../data";
import { Toggle } from "../ui/Toggle";
import type { Draft, Errors } from "./draft";
import { Field } from "./Field";
import { FileDrop } from "./FileDrop";

export function StepFiles({ d, set, errors }: { d: Draft; set: (p: Partial<Draft>) => void; errors: Errors }) {
  const client = findCustomer(d.customerId);
  return (
    <>
      <fieldset className="group">
        <legend>Files</legend>
        <FileDrop files={d.files} onChange={(files) => set({ files })} />
      </fieldset>
      <fieldset className="group">
        <legend>Notes and welcome</legend>
        <Field id="notes" label="Notes for the team" hint="Only your team sees these.">
          <textarea id="notes" rows={4} value={d.notes} onChange={(e) => set({ notes: e.target.value })} />
        </Field>
        <div className="toggle-row">
          <div>
            <strong>Send the client a welcome email</strong>
            <p className="muted small">With the start date, the lead and a link to the project page.</p>
          </div>
          <Toggle
            checked={d.notify}
            label="Send the client a welcome email"
            onChange={(on) =>
              set({ notify: on, clientEmail: on && !d.clientEmail ? (client?.email ?? "") : d.clientEmail })
            }
          />
        </div>
        {d.notify && (
          <Field id="clientEmail" label="Client email" error={errors.clientEmail}>
            <input
              id="clientEmail"
              type="email"
              value={d.clientEmail}
              onChange={(e) => set({ clientEmail: e.target.value })}
              aria-invalid={errors.clientEmail ? true : undefined}
            />
          </Field>
        )}
      </fieldset>
    </>
  );
}
