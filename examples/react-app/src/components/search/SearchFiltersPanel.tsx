import { type ResultType, resultTypes, type SearchFilters, statuses } from "./searchIndex";

export function SearchFiltersPanel({
  filters,
  counts,
  onChange,
}: {
  filters: SearchFilters;
  counts: Record<ResultType, number>;
  onChange: (f: SearchFilters) => void;
}) {
  const toggle = (t: ResultType) =>
    onChange({
      ...filters,
      types: filters.types.includes(t) ? filters.types.filter((x) => x !== t) : [...filters.types, t],
    });
  return (
    <aside className="search-filters" aria-label="Search filters">
      <fieldset>
        <legend>Type</legend>
        {resultTypes.map((t) => (
          <label key={t.id} className="check">
            <input type="checkbox" checked={filters.types.includes(t.id)} onChange={() => toggle(t.id)} />
            {t.label}
            <span className="count">{counts[t.id]}</span>
          </label>
        ))}
      </fieldset>
      <label className="stack-label">
        Status
        <select value={filters.status} onChange={(e) => onChange({ ...filters, status: e.target.value })}>
          <option value="">Any status</option>
          {statuses.map((s) => (
            <option key={s} value={s}>
              {s[0]!.toUpperCase() + s.slice(1)}
            </option>
          ))}
        </select>
      </label>
      <label className="stack-label">
        Date
        <select value={filters.within} onChange={(e) => onChange({ ...filters, within: e.target.value })}>
          <option value="any">Any time</option>
          <option value="30">Within 30 days</option>
          <option value="90">Within 90 days</option>
          <option value="365">Within a year</option>
        </select>
      </label>
      {(filters.types.length > 0 || filters.status || filters.within !== "any") && (
        <button
          type="button"
          className="link-button"
          onClick={() => onChange({ types: [], status: "", within: "any" })}
        >
          Clear filters
        </button>
      )}
    </aside>
  );
}
