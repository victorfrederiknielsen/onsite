import { members } from "../../data";
import { Avatar } from "../ui/Avatar";
import type { Draft, Errors } from "./draft";
import { Field } from "./Field";

export function StepSchedule({ d, set, errors }: { d: Draft; set: (p: Partial<Draft>) => void; errors: Errors }) {
  const people = members.filter((m) => m.status !== "deactivated");
  return (
    <>
      <fieldset className="group">
        <legend>Dates</legend>
        <div className="row">
          <Field id="start" label="Start date" error={errors.start}>
            <input
              id="start"
              type="date"
              value={d.start}
              onChange={(e) => set({ start: e.target.value })}
              aria-invalid={errors.start ? true : undefined}
            />
          </Field>
          <Field id="due" label="Due date" error={errors.due} hint="At least a week after the start.">
            <input
              id="due"
              type="date"
              value={d.due}
              min={d.start}
              onChange={(e) => set({ due: e.target.value })}
              aria-invalid={errors.due ? true : undefined}
            />
          </Field>
        </div>
      </fieldset>
      <fieldset className="group">
        <legend>People</legend>
        <Field id="lead" label="Project lead" error={errors.leadId}>
          <select
            id="lead"
            value={d.leadId}
            onChange={(e) => set({ leadId: e.target.value, teamIds: d.teamIds.filter((t) => t !== e.target.value) })}
            aria-invalid={errors.leadId ? true : undefined}
          >
            <option value="">Choose a lead</option>
            {people.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}, {m.title}
              </option>
            ))}
          </select>
        </Field>
        <div className="field">
          <span className="label-text">Team</span>
          <div className="people-picker">
            {people
              .filter((m) => m.id !== d.leadId)
              .map((m) => (
                <label key={m.id} className="person-check">
                  <input
                    type="checkbox"
                    checked={d.teamIds.includes(m.id)}
                    onChange={(e) =>
                      set({ teamIds: e.target.checked ? [...d.teamIds, m.id] : d.teamIds.filter((t) => t !== m.id) })
                    }
                  />
                  <Avatar name={m.name} size={26} />
                  <span>
                    {m.name}
                    <span className="muted small"> {m.title}</span>
                  </span>
                </label>
              ))}
          </div>
        </div>
      </fieldset>
    </>
  );
}
