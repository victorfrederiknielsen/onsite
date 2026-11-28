import "../components/search/search.css";

import { type FormEvent, useEffect, useState } from "react";
import { ResultGroup } from "../components/search/ResultGroup";
import { addRecent, clearRecent, recentSearches } from "../components/search/recent";
import { SearchFiltersPanel } from "../components/search/SearchFiltersPanel";
import { type ResultType, resultTypes, type SearchFilters, search } from "../components/search/searchIndex";
import { EmptyState } from "../components/ui/EmptyState";
import { go, href, type PageProps } from "../router";

export function Search({ route }: PageProps) {
  const q = route.query.get("q") ?? "";
  const [text, setText] = useState(q);
  const [filters, setFilters] = useState<SearchFilters>({ types: [], status: "", within: "any" });
  const [recent, setRecent] = useState(recentSearches);

  // The top bar's search changes q: follow it.
  useEffect(() => setText(q), [q]);

  const results = search(text, filters);
  const unfiltered = search(text, { types: [], status: filters.status, within: filters.within });
  const counts = Object.fromEntries(
    resultTypes.map((t) => [t.id, unfiltered.filter((r) => r.type === t.id).length]),
  ) as Record<ResultType, number>;

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = text.trim();
    if (v) {
      addRecent(v);
      setRecent(recentSearches());
    }
    go(href("/search", { q: v }));
  };

  return (
    <>
      <header className="page-head">
        <h1>Search</h1>
      </header>
      <search>
        <form className="search-big" onSubmit={submit}>
          <input
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Search invoices, customers, projects, people and tasks"
            aria-label="Search everything"
          />
          <button type="submit">Search</button>
        </form>
      </search>

      {!text.trim() ? (
        <section className="recent">
          <header className="panel-head">
            <h2>Recent searches</h2>
            {recent.length > 0 && (
              <button
                type="button"
                className="link-button"
                onClick={() => {
                  clearRecent();
                  setRecent([]);
                }}
              >
                Clear
              </button>
            )}
          </header>
          {recent.length === 0 ? (
            <p className="muted">Your searches show here.</p>
          ) : (
            <ul className="chips">
              {recent.map((r) => (
                <li key={r}>
                  <a className="chip" href={href("/search", { q: r })}>
                    {r}
                  </a>
                </li>
              ))}
            </ul>
          )}
          <p className="muted small">
            Tip: press <kbd>/</kbd> or <kbd>⌘K</kbd> anywhere to search.
          </p>
        </section>
      ) : (
        <div className="search-layout">
          <SearchFiltersPanel filters={filters} counts={counts} onChange={setFilters} />
          <div className="search-results">
            <p className="muted" aria-live="polite">
              {results.length} result{results.length === 1 ? "" : "s"} for “{text.trim()}”
            </p>
            {results.length === 0 ? (
              <EmptyState
                title="No results"
                action={
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setFilters({ types: [], status: "", within: "any" })}
                  >
                    Clear filters
                  </button>
                }
              >
                Nothing matches “{text.trim()}”
                {filters.types.length || filters.status || filters.within !== "any" ? " with these filters" : ""}. Check
                the spelling, or search for a customer, an invoice number such as INV-2042, or a person.
              </EmptyState>
            ) : (
              resultTypes.map((t) => (
                <ResultGroup key={t.id} label={t.label} query={text} results={results.filter((r) => r.type === t.id)} />
              ))
            )}
          </div>
        </div>
      )}
    </>
  );
}
