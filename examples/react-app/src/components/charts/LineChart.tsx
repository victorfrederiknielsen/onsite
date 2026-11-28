import { money } from "../../data";
import { niceMax, shortMoney } from "./scale";

const W = 640;
const H = 220;
const PAD = { top: 14, right: 16, bottom: 28, left: 48 };

/** A line with a soft area under it. Each point is a link when it has an href. */
export function LineChart({
  points,
  label,
}: {
  points: { label: string; value: number; href?: string }[];
  label: string;
}) {
  const max = niceMax(Math.max(...points.map((p) => p.value), 0));
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (points.length < 2 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const y = (v: number) => PAD.top + innerH - (v / max) * innerH;
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const area = `${line} L${x(points.length - 1)},${PAD.top + innerH} L${x(0)},${PAD.top + innerH} Z`;
  const ticks = [0, 0.5, 1].map((t) => t * max);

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
        {points.length > 0 && <path className="chart-area" d={area} />}
        {points.length > 0 && <path className="chart-line" d={line} />}
        {points.map((p, i) => {
          const dot = (
            <>
              <circle className="chart-dot" cx={x(i)} cy={y(p.value)} r={4.5}>
                <title>{`${p.label}: ${money(p.value)}`}</title>
              </circle>
              <text className="chart-x" x={x(i)} y={H - 8} textAnchor="middle">
                {p.label}
              </text>
            </>
          );
          return p.href ? (
            <a key={p.label} href={p.href} className="chart-link" aria-label={`${p.label}: open the report`}>
              {dot}
            </a>
          ) : (
            <g key={p.label}>{dot}</g>
          );
        })}
      </svg>
    </figure>
  );
}
