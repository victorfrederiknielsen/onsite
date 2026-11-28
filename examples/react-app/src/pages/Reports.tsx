import "../components/reports/reports.css";

import { useEffect, useRef, useState } from "react";

import { BarChart } from "../components/charts/BarChart";
import { LineChart } from "../components/charts/LineChart";
import { BreakdownTable } from "../components/reports/BreakdownTable";
import { ReportFilters, readReportQuery } from "../components/reports/ReportFilters";
import { ReportSkeleton } from "../components/reports/ReportSkeleton";
import { EmptyState } from "../components/ui/EmptyState";
import { findCustomer, invoices, money, monthLabel, monthTotals, shortMonth, sum } from "../data";
import { href, type PageProps } from "../router";

/** The months from a to b, both included: 2026-09, 2026-10, 2026-11. */
function span(from: string, to: string): string[] {
  const out: string[] = [];
  let [y, m] = from.split("-").map(Number) as [number, number];
  const end = to;
  for (let i = 0; i < 36; i++) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    if (key > end) break;
    out.push(key);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

export function Reports({ route }: PageProps) {
  const q = readReportQuery(route);
  const range = span(q.from, q.to);
  const client = findCustomer(q.customer);
  // Invoiced counts by issue date; collected counts by payment date, as on the dashboard.
  const pool = invoices.filter(
    (i) =>
      i.status !== "draft" &&
      (!q.customer || i.customerId === q.customer) &&
      (q.status === "all" || (q.status === "paid" ? i.status === "paid" : i.status !== "paid")),
  );
  const rows = pool.filter((i) => range.some((m) => i.issued.startsWith(m)));
  const totals = monthTotals(pool, range);

  // A short loading state after each filter change, as a real report would have.
  const [loading, setLoading] = useState(false);
  const key = `${q.from}|${q.to}|${q.customer}|${q.status}`;
  const shownKey = useRef(key);
  useEffect(() => {
    if (shownKey.current === key) return;
    shownKey.current = key;
    setLoading(true);
    const t = setTimeout(() => setLoading(false), 450);
    return () => clearTimeout(t);
  }, [key]);

  const title = range.length === 1 ? monthLabel(range[0]!) : `${monthLabel(q.from)} – ${monthLabel(q.to)}`;
  return (
    <>
      <header className="page-head">
        <div>
          <h1>Reports</h1>
          <p className="muted">
            {title}
            {client ? ` · ${client.name}` : ""}
          </p>
        </div>
        <button type="button" className="secondary">
          Export CSV
        </button>
      </header>
      <ReportFilters route={route} q={q} />

      {loading ? (
        <ReportSkeleton />
      ) : rows.length === 0 && sum(totals.map((t) => t.collected)) === 0 ? (
        <EmptyState
          title="No data for these filters"
          action={
            <a className="button-link" href={href("/reports")}>
              Clear filters
            </a>
          }
        >
          {client ? `${client.name} has no invoices in this range.` : "No invoices were issued in this range."} Try a
          wider date range or another customer.
        </EmptyState>
      ) : (
        <>
          <section className="report-summary">
            <div>
              <span className="muted">Invoiced</span>
              <strong>{money(sum(totals.map((t) => t.invoiced)))}</strong>
            </div>
            <div>
              <span className="muted">Collected</span>
              <strong>{money(sum(totals.map((t) => t.collected)))}</strong>
            </div>
            <div>
              <span className="muted">Invoices</span>
              <strong>{rows.length}</strong>
            </div>
          </section>
          <div className="report-charts">
            <section className="panel">
              <h2>Invoiced per month</h2>
              <BarChart
                label="Invoiced per month"
                series={[{ name: "Invoiced", className: "series-b" }]}
                groups={totals.map((t) => ({
                  label: shortMonth(t.month),
                  values: [t.invoiced],
                  href: href("/reports", { month: t.month, customer: q.customer }),
                }))}
              />
            </section>
            <section className="panel">
              <h2>Collected per month</h2>
              <LineChart
                label="Collected per month"
                points={totals.map((t) => ({
                  label: shortMonth(t.month),
                  value: t.collected,
                  href: href("/reports", { month: t.month, customer: q.customer }),
                }))}
              />
            </section>
          </div>
          <section className="panel">
            <h2>Breakdown by customer</h2>
            <BreakdownTable rows={rows} />
          </section>
        </>
      )}
    </>
  );
}
