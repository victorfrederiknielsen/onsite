import { money, monthTotals, sum } from "../../data";
import { href } from "../../router";
import { BarChart } from "../charts/BarChart";

/** Invoiced and collected per month. A month's bars open that month's report. */
export function RevenueChart() {
  const totals = monthTotals();
  return (
    <section className="panel revenue">
      <header className="panel-head">
        <div>
          <h2>Revenue</h2>
          <p className="muted">Last 6 months · {money(sum(totals.map((t) => t.collected)))} collected</p>
        </div>
        <a href="#/reports">Open reports</a>
      </header>
      <BarChart
        label="Invoiced and collected per month, June to November 2026"
        series={[
          { name: "Invoiced", className: "series-a" },
          { name: "Collected", className: "series-b" },
        ]}
        groups={totals.map((t) => ({
          label: t.label,
          values: [t.invoiced, t.collected],
          href: href("/reports", { month: t.month }),
        }))}
      />
    </section>
  );
}
