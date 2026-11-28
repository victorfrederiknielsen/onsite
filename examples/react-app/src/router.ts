// A small hash router: #/invoices/INV-2044?tab=payments. The browser's
// back and forward buttons work, because every move changes location.hash.

import { useEffect, useState } from "react";

export interface Route {
  /** The path without the query, such as "/invoices/INV-2044". */
  path: string;
  parts: string[];
  query: URLSearchParams;
}

export const START = "/dashboard";

/** What every page gets: the params of its pattern (such as id) and the route. */
export interface PageProps {
  params: Record<string, string>;
  route: Route;
}

export function parse(hash: string): Route {
  const raw = hash.replace(/^#/, "") || START;
  const [pathPart = "", queryPart = ""] = raw.split("?", 2);
  const path = `/${pathPart.replace(/^\/+|\/+$/g, "")}`;
  return {
    path: path === "/" ? START : path,
    parts: (path === "/" ? START : path).split("/").filter(Boolean).map(decodeURIComponent),
    query: new URLSearchParams(queryPart),
  };
}

/** The current route. It changes on every hash change. */
export function useRoute(): Route {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const on = () => setHash(location.hash);
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return parse(hash);
}

/** Matches a path against a pattern such as "invoices/:id". Returns the params, or null. */
export function match(pattern: string, parts: string[]): Record<string, string> | null {
  const want = pattern.split("/").filter(Boolean);
  if (want.length !== parts.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < want.length; i++) {
    const w = want[i]!;
    const p = parts[i]!;
    if (w.startsWith(":")) params[w.slice(1)] = p;
    else if (w !== p) return null;
  }
  return params;
}

/** A hash link, such as href("/invoices", { status: "overdue" }) → "#/invoices?status=overdue". */
export function href(path: string, query: Record<string, string | undefined | null> = {}): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v) q.set(k, v);
  const s = q.toString();
  return `#${path}${s ? `?${s}` : ""}`;
}

/** The current path with some query values changed. A null or empty value is dropped. */
export function withQuery(route: Route, changes: Record<string, string | null | undefined>): string {
  const q: Record<string, string> = {};
  route.query.forEach((v, k) => {
    q[k] = v;
  });
  return href(route.path, { ...q, ...changes });
}

/** Moves to a hash link. */
export function go(to: string): void {
  location.hash = to.replace(/^#/, "");
}
