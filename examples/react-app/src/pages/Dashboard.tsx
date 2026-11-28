import "../components/dashboard/dashboard.css";

import { ActivityList } from "../components/dashboard/ActivityList";
import { KpiCard } from "../components/dashboard/KpiCard";
import { MyTasks } from "../components/dashboard/MyTasks";
import { OverdueCallout } from "../components/dashboard/OverdueCallout";
import { RevenueChart } from "../components/dashboard/RevenueChart";
import { UpcomingPayments } from "../components/dashboard/UpcomingPayments";
import {
  activity,
  collectedIn,
  day,
  me,
  money,
  openInvoices,
  outstanding,
  overdueInvoices,
  overdueTotal,
  projects,
  TODAY,
} from "../data";
import { href } from "../router";

export function Dashboard() {
  const now = collectedIn("2026-11");
  const before = collectedIn("2026-10");
  const change = Math.round(((now - before) / before) * 100);
  const over = projects.filter((p) => p.spent > p.budget).length;
  return (
    <>
      <header className="page-head dash-head">
        <div>
          <p className="eyebrow">
            {new Date(`${TODAY}T12:00:00`).toLocaleDateString("en-US", { weekday: "long" })}, {day(TODAY)}
          </p>
          <h1>Good afternoon, {me.name.split(" ")[0]}</h1>
        </div>
        <div className="head-actions">
          <a className="button-link secondary" href="#/projects/new">
            New project
          </a>
          <a className="button-link" href="#/invoices">
            Create invoice
          </a>
        </div>
      </header>

      <section className="kpis" aria-label="Key numbers">
        <KpiCard
          label="Collected in November"
          value={money(now)}
          note={`${change > 0 ? "+" : ""}${change}% from October`}
          tone={change >= 0 ? "good" : "bad"}
          href={href("/reports", { month: "2026-11" })}
        />
        <KpiCard
          label="Outstanding"
          value={money(outstanding())}
          note={`${openInvoices().length} open invoices`}
          href={href("/invoices", { status: "open" })}
        />
        <KpiCard
          label="Overdue"
          value={money(overdueTotal())}
          note={`${overdueInvoices().length} invoices past due`}
          tone="alert"
          href={href("/invoices", { status: "overdue" })}
        />
        <KpiCard
          label="Active projects"
          value={String(projects.length)}
          note={over ? `${over} over budget` : "All on budget"}
          href="#/projects"
        />
      </section>

      <OverdueCallout />

      <div className="dash-grid">
        <RevenueChart />
        <section className="panel">
          <header className="panel-head">
            <h2>Recent activity</h2>
            <a href="#/inbox">Inbox</a>
          </header>
          <ActivityList items={activity.slice(0, 7)} />
        </section>
        <MyTasks />
        <UpcomingPayments />
      </div>
    </>
  );
}
