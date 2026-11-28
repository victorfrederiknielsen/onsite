import { money } from "../../data";
import { niceMax, shortMoney } from "./scale";

export interface BarGroup {
  label: string;
  /** One value per series. */
  values: number[];
  /** Where a click on the group goes. */
  href?: string;
}

const W = 640;
const H = 240;
const PAD = { top: 12, right: 8, bottom: 28, left: 48 };

/** Grouped bars with a money axis. Each group is a link when it has an href. */
export function BarChart({
  groups,
  series,
  label,
}: {
  groups: BarGroup[];
  series: { name: string; className: string }[];
  label: string;
}) {
  const max = niceMax(Math.max(...groups.flatMap((g) => g.values), 0));
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const slot = innerW / Math.max(groups.length, 1);
  const barW = Math.min(28, (slot * 0.7) / series.length);
  const y = (v: number) => PAD.top + innerH - (v / max) * innerH;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);

  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        {ticks.map((t) => (
          <g key={t} className="chart-grid">
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} />
            <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end">
              {shortMoney(t)}
            </text>
          </g>
        ))}
        {groups.map((g, gi) => {
          const x0 = PAD.left + gi * slot + (slot - barW * series.length - 4 * (series.length - 1)) / 2;
          const bars = g.values.map((v, si) => (
            <rect
              key={series[si]?.name}
              className={`chart-bar ${series[si]?.className ?? ""}`}
              x={x0 + si * (barW + 4)}
              y={y(v)}
              width={barW}
              height={Math.max(PAD.top + innerH - y(v), v > 0 ? 2 : 0)}
              rx={4}
            >
              <title>{`${g.label}, ${series[si]?.name}: ${money(v)}`}</title>
            </rect>
          ));
          const tx = PAD.left + gi * slot + slot / 2;
          return g.href ? (
            <a key={g.label} href={g.href} className="chart-link" aria-label={`${g.label}: open the report`}>
              <rect className="chart-hit" x={PAD.left + gi * slot} y={PAD.top} width={slot} height={innerH} />
              {bars}
              <text className="chart-x" x={tx} y={H - 8} textAnchor="middle">
                {g.label}
              </text>
            </a>
          ) : (
            <g key={g.label}>
              {bars}
              <text className="chart-x" x={tx} y={H - 8} textAnchor="middle">
                {g.label}
              </text>
            </g>
          );
        })}
      </svg>
      {series.length > 1 && (
        <figcaption className="chart-legend">
          {series.map((s) => (
            <span key={s.name}>
              <i className={`swatch ${s.className}`} aria-hidden="true" />
              {s.name}
            </span>
          ))}
        </figcaption>
      )}
    </figure>
  );
}
