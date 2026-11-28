import { type Project, wholeMoney } from "../../data";

export function BudgetPanel({ project, invoiced }: { project: Project; invoiced: number }) {
  const used = Math.round((project.spent / project.budget) * 100);
  const over = project.spent > project.budget;
  return (
    <section className="panel">
      <h2>Budget</h2>
      <div className={over ? "budget over" : "budget"} style={{ borderTop: 0, marginTop: 0, paddingTop: 0 }}>
        <div className="budget-head">
          <span className="budget-label">{over ? "Over budget" : "Spent"}</span>
          <span className="budget-pct">{over ? `${used - 100}% over` : `${used}% used`}</span>
        </div>
        <div className="budget-bar" role="progressbar" aria-valuenow={used} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ width: `${Math.min(used, 100)}%` }} />
        </div>
        <div className="budget-amounts">
          <strong>{wholeMoney(project.spent)}</strong>
          <span className="muted"> of {wholeMoney(project.budget)}</span>
        </div>
      </div>
      <dl className="fact-list">
        <div>
          <dt>Invoiced</dt>
          <dd>{wholeMoney(invoiced)}</dd>
        </div>
        <div>
          <dt>Left to spend</dt>
          <dd>{over ? "—" : wholeMoney(project.budget - project.spent)}</dd>
        </div>
      </dl>
    </section>
  );
}
