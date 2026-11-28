import "../components/board/board.css";
import "../components/projects/projects.css";

import { TaskDrawer } from "../components/board/TaskDrawer";
import { BudgetPanel } from "../components/projects/BudgetPanel";
import { TaskList } from "../components/projects/TaskList";
import { TeamList } from "../components/projects/TeamList";
import { StatusBadge } from "../components/StatusBadge";
import { Breadcrumbs } from "../components/ui/Breadcrumbs";
import { EmptyState } from "../components/ui/EmptyState";
import { customer, day, findTask, invoices, type Member, member, money, project, sum, tasks } from "../data";
import { go, href, type PageProps, withQuery } from "../router";

export function ProjectDetail({ params, route }: PageProps) {
  const p = project(params.id ?? "");
  if (!p) {
    return (
      <EmptyState title="No such project" action={<a href="#/projects">Back to projects</a>}>
        {params.id} is not in Ledgerly.
      </EmptyState>
    );
  }
  const client = customer(p.customerId);
  const lead = member(p.leadId);
  const mine = tasks.filter((t) => t.projectId === p.id);
  const open = findTask(route.query.get("task") ?? "");
  const billed = invoices.filter((i) => i.projectId === p.id);
  const done = mine.filter((t) => t.status === "done").length;

  return (
    <>
      <Breadcrumbs items={[{ label: "Projects", href: "#/projects" }, { label: p.name }]} />
      <header className="page-head detail-head">
        <div>
          <h1>{p.name}</h1>
          <p className="muted">
            For <a href={`#/customers/${client.id}`}>{client.name}</a> · led by{" "}
            {lead && <a href={`#/team/${lead.id}`}>{lead.name}</a>} · due {day(p.dueDate)}
          </p>
        </div>
        <div className="head-actions">
          <a className="button-link secondary" href={href("/board", { project: p.id })}>
            Open on the board
          </a>
          <button type="button">Add task</button>
        </div>
      </header>

      <div className="project-layout">
        <div className="project-main">
          <section className="panel">
            <h2>Overview</h2>
            <p>{p.summary}</p>
            <div className="progress-line">
              <span>
                {done} of {mine.length} tasks done
              </span>
              <span className="progress">
                <span style={{ width: `${mine.length ? (done / mine.length) * 100 : 0}%` }} />
              </span>
              <span className="muted">
                {day(p.start)} – {day(p.dueDate)}
              </span>
            </div>
          </section>
          <section className="panel">
            <header className="panel-head">
              <h2>Tasks</h2>
              <a href={href("/board", { project: p.id })}>Board view</a>
            </header>
            <TaskList tasks={mine} hrefOf={(t) => withQuery(route, { task: t.id })} />
          </section>
        </div>
        <div className="project-side">
          <BudgetPanel project={p} invoiced={sum(billed.filter((i) => i.status !== "draft").map((i) => i.amount))} />
          <TeamList people={p.teamIds.map(member).filter((m): m is Member => Boolean(m))} leadId={p.leadId} />
          <section className="panel">
            <h2>Invoices</h2>
            {billed.length === 0 && <p className="muted">No invoices for this project.</p>}
            <ul className="mini-list">
              {billed.map((i) => (
                <li key={i.id}>
                  <a href={`#/invoices/${i.id}`}>
                    <span className="mini-main">
                      <span className="mini-title mono">{i.id}</span>
                      <span className="muted">{day(i.issued)}</span>
                    </span>
                    <span className="mini-side">
                      <strong className="mini-amount">{money(i.amount)}</strong>
                      <StatusBadge status={i.status} />
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
      {open && <TaskDrawer key={open.id} task={open} onClose={() => go(withQuery(route, { task: null }))} />}
    </>
  );
}
