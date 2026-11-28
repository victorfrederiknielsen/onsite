import { Highlight } from "../ui/Highlight";
import type { Result } from "./searchIndex";

export function ResultGroup({ label, results, query }: { label: string; results: Result[]; query: string }) {
  if (results.length === 0) return null;
  return (
    <section className="result-group">
      <h2>
        {label} <span className="count">{results.length}</span>
      </h2>
      <ul>
        {results.map((r) => (
          <li key={`${r.type}-${r.id}`}>
            <a href={r.href} className="result">
              <span className="result-title">
                <Highlight text={r.title} query={query} />
              </span>
              <span className="result-sub muted">
                <Highlight text={r.subtitle} query={query} />
              </span>
              {r.status && <span className={`result-status st-${r.status.replace(" ", "-")}`}>{r.status}</span>}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
