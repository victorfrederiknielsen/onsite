// Which elements a change touches. A write names the lines it changed; the
// overlay needs the elements to flash. The stamp (stamp.ts) names each host
// element by the line and column of its opening tag, so this module finds
// the host JSX elements whose lines meet the changed lines, and answers with
// their stamps. For a style sheet, it answers with the selectors of the
// rules that meet the changed lines. For the Alt view, it moves a take's
// changed lines into the lines of the version that the page shows (diff and
// mapRange). Ported from Loupe (T-196).

import type { LineRange, Marks } from "@onsite/core";
import { parseJsx } from "./stamp.ts";

/**
 * Lines from 1, both ends included. When from > to, the change only
 * removed lines, at the point before line from.
 */
export type Range = LineRange;

/** The most selectors that one style rule gives. */
export const MAX_SELECTORS_PER_RULE = 30;

interface Node {
  type: string;
  loc?: { start: { line: number; column: number }; end: { line: number } } | null;
  [key: string]: unknown;
}

const skipKeys = new Set([
  "loc",
  "start",
  "end",
  "extra",
  "leadingComments",
  "trailingComments",
  "innerComments",
  "range",
]);

const isNode = (v: unknown): v is Node =>
  typeof v === "object" && v !== null && typeof (v as { type?: unknown }).type === "string";

/** One host element of a file: its stamp and its lines. */
interface El {
  stamp: string;
  start: number;
  end: number;
  parent: number; // the nearest host element around it, or -1
  fn: number; // the innermost function around it, or -1
}

/** A function of the file, with its lines. */
interface Fn {
  start: number;
  end: number;
}

const fnTypes = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"]);

/** hostElements lists the host JSX elements of code, as stamp() stamps them. */
function hostElements(code: string, file: string): { els: El[]; fns: Fn[] } | null {
  const ast = parseJsx(code) as Node | null;
  if (!ast) return null;
  const els: El[] = [];
  const fns: Fn[] = [];
  const visit = (n: Node, parent: number, fn: number) => {
    if (fnTypes.has(n.type) && n.loc) {
      fns.push({ start: n.loc.start.line, end: n.loc.end.line });
      fn = fns.length - 1;
    }
    if (n.type === "JSXElement" && n.loc) {
      const open = n.openingElement as Node;
      const name = open.name as Node;
      if (name.type === "JSXIdentifier" && typeof name.name === "string" && /^[a-z]/.test(name.name) && open.loc) {
        const at = open.loc.start;
        els.push({
          stamp: `${file}:${at.line}:${at.column + 1}`,
          start: n.loc.start.line,
          end: n.loc.end.line,
          parent,
          fn,
        });
        parent = els.length - 1;
      }
    }
    for (const key of Object.keys(n)) {
      if (skipKeys.has(key)) continue;
      const v = n[key];
      if (Array.isArray(v)) {
        for (const c of v) if (isNode(c)) visit(c, parent, fn);
      } else if (isNode(v)) {
        visit(v, parent, fn);
      }
    }
  };
  visit(ast, -1, -1);
  return { els, fns };
}

/**
 * touched returns the stamps of the host elements of code (a JSX or TSX
 * file, named file as in the stamp) that the changed lines touch:
 *
 * - an element that the change holds whole, unless an element around it
 *   is held whole too (the outermost one);
 * - an element that the change meets but does not hold, when no element
 *   inside it meets the change (the innermost one);
 * - for a change between elements, such as a removal, the innermost
 *   element around that point;
 * - for a change that meets no element, such as a line of logic above
 *   the return, the outermost elements of the function around it.
 */
export function touched(code: string, file: string, ranges: Range[]): string[] {
  const parsed = hostElements(code, file);
  if (!parsed) return [];
  const { els, fns } = parsed;
  const out = new Set<string>();
  for (const r of ranges) {
    const hit = new Set<number>();
    if (r.from > r.to) {
      // A point before line from: the innermost element around it.
      let best = -1;
      els.forEach((e, i) => {
        if (e.start < r.from && e.end >= r.from && (best < 0 || e.end - e.start <= els[best]!.end - els[best]!.start))
          best = i;
      });
      if (best >= 0) hit.add(best);
    } else {
      const meets = els.map((e) => e.start <= r.to && e.end >= r.from);
      const whole = els.map((e) => e.start >= r.from && e.end <= r.to);
      const inner = els.map(() => false); // an element inside it meets the change
      els.forEach((e, i) => {
        if (!meets[i]) return;
        for (let p = e.parent; p >= 0; p = els[p]!.parent) inner[p] = true;
      });
      els.forEach((e, i) => {
        if (!meets[i]) return;
        if (whole[i]) {
          if (e.parent < 0 || !whole[e.parent]) hit.add(i);
        } else if (!inner[i]) {
          hit.add(i);
        }
      });
    }
    if (hit.size === 0) {
      // No element: the elements of the innermost function around the change.
      const line = Math.min(r.from, r.to);
      let best = -1;
      fns.forEach((f, i) => {
        if (f.start <= line && f.end >= Math.max(r.from, r.to) && els.some((e) => e.fn === i)) {
          if (best < 0 || f.end - f.start < fns[best]!.end - fns[best]!.start) best = i;
        }
      });
      if (best >= 0) {
        const f = fns[best]!;
        els.forEach((e, i) => {
          const p = e.parent >= 0 ? els[e.parent]! : null;
          if (e.fn === best && (!p || p.start < f.start || p.end > f.end)) hit.add(i);
        });
      }
    }
    for (const i of hit) out.add(els[i]!.stamp);
  }
  return [...out];
}

/** Pseudo-classes and pseudo-elements that do not match an element at rest. */
const restless =
  /::?(hover|focus|focus-visible|focus-within|active|visited|before|after|placeholder|selection|marker|first-letter|first-line|backdrop)\b(\([^)]*\))?/g;

/**
 * cssSelectors returns the selectors of the style rules in code that the
 * changed lines meet, cut to what matches an element at rest (no :hover,
 * no ::before). It skips the frames of @keyframes and the page's root.
 */
export function cssSelectors(code: string, ranges: Range[]): string[] {
  interface Rule {
    sel: string;
    start: number;
    end: number;
  }
  const rules: Rule[] = [];
  const stack: { sel: string; start: number; keyframes: boolean }[] = [];
  let line = 1;
  let text = "";
  let textLine = 1;
  for (let i = 0; i < code.length; i++) {
    const c = code[i]!;
    if (c === "/" && code[i + 1] === "*") {
      const end = code.indexOf("*/", i + 2);
      const stop = end < 0 ? code.length : end + 2;
      for (let j = i; j < stop; j++) if (code[j] === "\n") line++;
      i = stop - 1;
      continue;
    }
    if (c === '"' || c === "'") {
      const end = code.indexOf(c, i + 1);
      const stop = end < 0 ? code.length : end;
      text += code.slice(i, stop + 1);
      i = stop;
      continue;
    }
    if (c === "{") {
      const sel = text.trim();
      const inFrames = stack.some((s) => s.keyframes);
      stack.push({ sel: inFrames ? "" : sel, start: textLine, keyframes: /^@(-\w+-)?keyframes\b/.test(sel) });
      text = "";
      continue;
    }
    if (c === "}") {
      const open = stack.pop();
      if (open?.sel && !open.sel.startsWith("@")) rules.push({ sel: open.sel, start: open.start, end: line });
      text = "";
      continue;
    }
    if (c === ";") {
      text = "";
      continue;
    }
    if (c === "\n") line++;
    if (!text.trim() && c.trim()) textLine = line;
    text += c;
  }
  const out = new Set<string>();
  for (const r of ranges) {
    const lo = Math.min(r.from, r.to);
    const hi = Math.max(r.from, r.to);
    for (const rule of rules) {
      const meets = r.from > r.to ? rule.start < r.from && rule.end >= r.from : rule.start <= hi && rule.end >= lo;
      if (!meets || rule.sel.includes("&")) continue;
      let n = 0;
      for (let part of rule.sel.split(",")) {
        part = part.replace(restless, "").replace(/\s+/g, " ").trim();
        if (!part || /^(:root|html|body|\*)$/.test(part)) continue;
        if (n >= MAX_SELECTORS_PER_RULE) break;
        n++;
        out.add(part);
      }
    }
  }
  return [...out];
}

/**
 * A hunk of a line diff: lines aFrom..aTo of a became bFrom..bTo of b.
 * An empty side has from = to + 1: the point before line from.
 */
export interface Hunk {
  aFrom: number;
  aTo: number;
  bFrom: number;
  bTo: number;
}

const lines = (s: string) => s.split("\n");

/**
 * diff returns the hunks between a and b, by lines. It trims the lines
 * they share at the start and the end, and finds the longest common
 * subsequence of the rest. When the rest is too large for that, the rest
 * is one hunk.
 */
export function diff(a: string, b: string): Hunk[] {
  const x = lines(a);
  const y = lines(b);
  let head = 0;
  while (head < x.length && head < y.length && x[head] === y[head]) head++;
  let tail = 0;
  while (tail < x.length - head && tail < y.length - head && x[x.length - 1 - tail] === y[y.length - 1 - tail]) tail++;
  const xs = x.slice(head, x.length - tail);
  const ys = y.slice(head, y.length - tail);
  if (!xs.length && !ys.length) return [];
  const n = xs.length;
  const m = ys.length;
  if (n * m > 4_000_000 || !n || !m) return [{ aFrom: head + 1, aTo: head + n, bFrom: head + 1, bTo: head + m }];
  // lcs[i][j] is the length of the longest common subsequence of xs[i:] and ys[j:].
  const w = m + 1;
  const lcs = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i * w + j] =
        xs[i] === ys[j] ? lcs[(i + 1) * w + j + 1]! + 1 : Math.max(lcs[(i + 1) * w + j]!, lcs[i * w + j + 1]!);
    }
  }
  const out: Hunk[] = [];
  let i = 0;
  let j = 0;
  let open: Hunk | null = null;
  const close = () => {
    if (open) out.push(open);
    open = null;
  };
  while (i < n || j < m) {
    if (i < n && j < m && xs[i] === ys[j]) {
      close();
      i++;
      j++;
      continue;
    }
    open ??= { aFrom: head + i + 1, aTo: head + i, bFrom: head + j + 1, bTo: head + j };
    if (j < m && (i >= n || lcs[i * w + j + 1]! >= lcs[(i + 1) * w + j]!)) {
      j++;
      open.bTo = head + j;
    } else {
      i++;
      open.aTo = head + i;
    }
  }
  close();
  return out;
}

/** mapLine returns the lines of b that line x of a became, through hunks. */
function mapLine(hunks: Hunk[], x: number): [number, number] {
  let off = 0;
  for (const h of hunks) {
    if (x < h.aFrom) break;
    if (x <= h.aTo) return h.bFrom <= h.bTo ? [h.bFrom, h.bTo] : [h.bTo, h.bFrom];
    off += h.bTo - h.bFrom - (h.aTo - h.aFrom);
  }
  return [x + off, x + off];
}

/**
 * mapRange moves a range of a's lines to b's lines, through the hunks
 * between a and b. A point stays a point.
 */
export function mapRange(hunks: Hunk[], r: Range): Range {
  if (r.from > r.to) {
    const p = mapLine(hunks, r.from)[0];
    return { from: p, to: p - 1 };
  }
  return { from: mapLine(hunks, r.from)[0], to: mapLine(hunks, r.to)[1] };
}

/** changedIn returns the ranges of b's lines that differ from a. */
export function changedIn(a: string, b: string): Range[] {
  return diff(a, b).map((h) => ({ from: h.bFrom, to: h.bTo }));
}

/** changedFrom returns the ranges of a's lines that b changes. */
export function changedFrom(a: string, b: string): Range[] {
  return diff(a, b).map((h) => ({ from: h.aFrom, to: h.aTo }));
}

/** Says whether a file is a JSX or TSX module, whose host elements carry stamps. */
export const isJsx = (path: string) => /\.[jt]sx$/.test(path);
/** Says whether a file is a style sheet. */
export const isCss = (path: string) => /\.css$/.test(path);

/**
 * Finds what the ranges of a file touch in the page: stamps for JSX,
 * selectors for a style sheet, nothing for other files. `file` is the
 * root-relative path that the stamps name.
 */
export function marksOf(file: string, code: string, ranges: Range[]): Marks {
  if (isJsx(file)) return { stamps: touched(code, file, ranges), selectors: [] };
  if (isCss(file)) return { stamps: [], selectors: cssSelectors(code, ranges) };
  return { stamps: [], selectors: [] };
}
