import { day, findCustomer, member, money } from "../../data";
import { type Draft, total } from "./draft";

const billingLabel = { fixed: "Fixed fee", hourly: "Time and materials", retainer: "Retainer" };

function Block({
  title,
  step,
  onEdit,
  rows,
}: {
  title: string;
  step: number;
  onEdit: (i: number) => void;
  rows: [string, string][];
}) {
  return (
    <section className="review-block">
      <header>
        <h3>{title}</h3>
        <button type="button" className="link-button" onClick={() => onEdit(step)}>
          Edit
        </button>
      </header>
      <dl className="fact-list">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function StepReview({ d, onEdit }: { d: Draft; onEdit: (i: number) => void }) {
  const value = total(d);
  return (
    <div className="review">
      <Block
        title="Basics"
        step={0}
        onEdit={onEdit}
        rows={[
          ["Name", d.name],
          ["Customer", findCustomer(d.customerId)?.name ?? "—"],
          ["Billing", billingLabel[d.billing]],
          ["Value", Number.isFinite(value) ? money(value) : "—"],
        ]}
      />
      <Block
        title="Schedule and team"
        step={1}
        onEdit={onEdit}
        rows={[
          ["Dates", `${day(d.start)} – ${day(d.due)}`],
          ["Lead", member(d.leadId)?.name ?? "—"],
          ["Team", d.teamIds.map((t) => member(t)?.name).join(", ") || "Just the lead"],
        ]}
      />
      <Block
        title="Files and notes"
        step={2}
        onEdit={onEdit}
        rows={[
          ["Files", d.files.length ? d.files.join(", ") : "None"],
          ["Notes", d.notes || "None"],
          ["Welcome email", d.notify ? `To ${d.clientEmail}` : "Off"],
        ]}
      />
    </div>
  );
}
