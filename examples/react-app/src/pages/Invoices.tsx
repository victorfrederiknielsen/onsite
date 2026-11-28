import { InvoiceTable } from "../components/InvoiceTable";
import { invoices, money } from "../data";

// Sample history: the seven weeks before today, made up for the trend lines.
// The current week is appended from the real invoices below.
const sampleOutstandingHistory = [41200, 44850, 39900, 47300, 52100, 49650, 55400];
const sampleOverdueHistory = [4200, 5100, 6850, 6100, 8300, 9450, 10200];
const sampleInvoiceCountHistory = [2, 3, 3, 4, 5, 6, 7];

function Sparkline({ points, label }: { points: number[]; label: string }) {
  const w = 96;
  const h = 32;
  const pad = 3;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const xy = points.map((p, i) => [
    pad + (i * (w - pad * 2)) / (points.length - 1),
    pad + (1 - (p - min) / span) * (h - pad * 2),
  ]);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L${xy[xy.length - 1][0].toFixed(1)},${h} L${xy[0][0].toFixed(1)},${h} Z`;
  const [lx, ly] = xy[xy.length - 1];
  return (
    <svg className="spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
      <path d={area} fill="currentColor" opacity="0.12" />
      <path d={line} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lx} cy={ly} r="2.5" fill="currentColor" />
    </svg>
  );
}

function change(points: number[]) {
  const first = points[0];
  const last = points[points.length - 1];
  const pct = first ? Math.round(((last - first) / first) * 100) : 0;
  return `${pct >= 0 ? "↑" : "↓"} ${Math.abs(pct)}% in 8 weeks`;
}

export function Invoices() {
  const open = invoices.filter((i) => i.status === "due" || i.status === "overdue");
  const overdue = invoices.filter((i) => i.status === "overdue");
  const sum = (xs: typeof invoices) => xs.reduce((n, i) => n + i.amount, 0);
  const stats = [
    { label: "Outstanding", value: money(sum(open)), trend: [...sampleOutstandingHistory, sum(open)] },
    { label: "Overdue", value: money(sum(overdue)), trend: [...sampleOverdueHistory, sum(overdue)] },
    {
      label: "Invoices this quarter",
      value: String(invoices.length),
      trend: [...sampleInvoiceCountHistory, invoices.length],
    },
  ];
  return (
    <>
      <header className="page-head">
        <h1>Invoices</h1>
        <button type="button">New invoice</button>
      </header>
      <section className="stats">
        {stats.map((s) => (
          <div className="stat" key={s.label}>
            <span className="muted">{s.label}</span>
            <div className="stat-row">
              <strong>{s.value}</strong>
              <Sparkline points={s.trend} label={`${s.label} trend, last 8 weeks`} />
            </div>
            <span className="stat-change">{change(s.trend)}</span>
          </div>
        ))}
      </section>
      <InvoiceTable rows={invoices} />
    </>
  );
}
