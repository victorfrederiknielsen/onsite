import { customer, day, member, type Project, wholeMoney } from "../data";
import { Avatar } from "./ui/Avatar";

export function ProjectCard({ project }: { project: Project }) {
  const used = Math.round((project.spent / project.budget) * 100);
  const lead = member(project.leadId);
  return (
    <article className="card">
      <div className="card-head">
        <div className="card-title">
          <h3>
            <a className="card-link" href={`#/projects/${project.id}`}>
              {project.name}
            </a>
          </h3>
          <p className="muted">{customer(project.customerId).name}</p>
        </div>
        <div className="card-meta">
          <span className="due" title={`Due ${day(project.dueDate)}`}>
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <rect x="2" y="3" width="12" height="11" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <path
                d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
            <span className="visually-hidden">Due </span>
            {day(project.dueDate)}
          </span>
          {lead && <Avatar name={lead.name} label={`Lead: ${lead.name}`} />}
        </div>
      </div>
      <div className={used > 100 ? "budget over" : "budget"}>
        <div className="budget-head">
          <span className="budget-label">Budget</span>
          <span className="budget-pct">{used > 100 ? `${used - 100}% over` : `${used}% used`}</span>
        </div>
        <div className="budget-bar" role="progressbar" aria-valuenow={used} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ width: `${Math.min(used, 100)}%` }} />
        </div>
        <div className="budget-amounts">
          <strong>{wholeMoney(project.spent)}</strong>
          <span className="muted"> of {wholeMoney(project.budget)}</span>
        </div>
      </div>
      <ul className="tags">
        {project.tags.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </article>
  );
}
