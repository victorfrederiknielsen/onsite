import { customers } from "../../data";
import { go, href, type Route, withQuery } from "../../router";

export interface ReportQuery {
  from: string;
  to: string;
  customer: string;
  status: "all" | "paid" | "open";
}

const presets = [
  { label: "Last 3 months", from: "2026-09", to: "2026-11" },
  { label: "Last 6 months", from: "2026-06", to: "2026-11" },
  { label: "This year", from: "2026-01", to: "2026-11" },
];

export function readReportQuery(route: Route): ReportQuery {
  const month = route.query.get("month");
  const status = route.query.get("status");
  return {
    from: month ?? route.query.get("from") ?? "2026-06",
    to: month ?? route.query.get("to") ?? "2026-11",
    customer: route.query.get("customer") ?? "",
    status: status === "paid" || status === "open" ? status : "all",
  };
}

/** The filter bar. Every change goes into the URL, so a filtered report can be shared. */
export function ReportFilters({ route, q }: { route: Route; q: ReportQuery }) {
  const set = (changes: Record<string, string | null>) => go(withQuery(route, { month: null, ...changes }));
  const preset = presets.find((p) => p.from === q.from && p.to === q.to)?.label ?? "custom";
  return (
    <form className="report-filters" onSubmit={(e) => e.preventDefault()} aria-label="Report filters">
      <label className="inline-field">
        Range
        <select
          value={preset}
          onChange={(e) => {
            const p = presets.find((x) => x.label === e.target.value);
            if (p) set({ from: p.from, to: p.to });
          }}
        >
          {presets.map((p) => (
            <option key={p.label}>{p.label}</option>
          ))}
          <option value="custom">Custom</option>
        </select>
      </label>
      <span className="date-range">
        <input
          type="month"
          aria-label="From"
          value={q.from}
          max={q.to}
          onChange={(e) => e.target.value && set({ from: e.target.value, to: q.to })}
        />
        <span aria-hidden="true">–</span>
        <input
          type="month"
          aria-label="To"
          value={q.to}
          min={q.from}
          onChange={(e) => e.target.value && set({ from: q.from, to: e.target.value })}
        />
      </span>
      <label className="inline-field">
        Customer
        <select value={q.customer} onChange={(e) => set({ from: q.from, to: q.to, customer: e.target.value })}>
          <option value="">All customers</option>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="segmented">
        <legend className="visually-hidden">Status</legend>
        {(["all", "paid", "open"] as const).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={q.status === s}
            onClick={() => set({ from: q.from, to: q.to, status: s === "all" ? null : s })}
          >
            {s === "all" ? "All" : s === "paid" ? "Paid" : "Open"}
          </button>
        ))}
      </fieldset>
      <a className="reset-link" href={href("/reports")}>
        Reset
      </a>
    </form>
  );
}
