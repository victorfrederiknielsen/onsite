// The props reader: for a selected element, the props of its nearest React
// components, read from the fiber that React puts on the DOM node. The
// props become JSON without functions, React elements, DOM nodes and
// cycles, cut to PROPS_CAP bytes each. It only reads.

import type { ComponentProps } from "@onsite/core";
import { PROPS_CAP } from "@onsite/core";
import { cutBytes } from "./cut.ts";

/** The parts of a React fiber that the reader uses. */
export interface FiberLike {
  tag?: number;
  type?: unknown;
  memoizedProps?: unknown;
  return?: FiberLike | null;
  _debugSource?: { fileName?: string; lineNumber?: number; columnNumber?: number } | null;
}

/** The most components the reader returns for one element. */
export const MAX_COMPONENTS = 3;

/** The fiber on a DOM node: `__reactFiber$…` (React 17 and later) or `__reactInternalInstance$…`. */
export function fiberOf(el: Element): FiberLike | null {
  for (let node: Element | null = el; node; node = node.parentElement) {
    for (const key of Object.keys(node)) {
      if (key.startsWith("__reactFiber$") || key.startsWith("__reactInternalInstance$")) {
        return (node as unknown as Record<string, FiberLike>)[key] ?? null;
      }
    }
  }
  return null;
}

type Named = { displayName?: unknown; name?: unknown; render?: unknown; type?: unknown };

/** The name of a component type: a function, a class, or a memo or forwardRef wrapper. */
function nameOfType(type: unknown, depth = 0): string | null {
  if (depth > 3 || !type) return null;
  if (typeof type === "function") {
    const t = type as Named;
    return (typeof t.displayName === "string" && t.displayName) || (typeof t.name === "string" && t.name) || null;
  }
  if (typeof type === "object") {
    const t = type as Named;
    if (typeof t.displayName === "string" && t.displayName) return t.displayName;
    return nameOfType(t.render, depth + 1) ?? nameOfType(t.type, depth + 1);
  }
  return null;
}

/** True for a fiber of a component: a function, a class, forwardRef or memo. */
function isComponent(f: FiberLike): boolean {
  if (typeof f.type === "function") return true;
  return typeof f.type === "object" && f.type !== null && nameOfType(f.type) !== null;
}

const LEFT_OUT = Symbol("left out");
const MAX_DEPTH = 8;
const MAX_ITEMS = 100;

function isReactElement(v: object): boolean {
  const t = (v as { $$typeof?: unknown }).$$typeof;
  return typeof t === "symbol" || typeof t === "number";
}

function isDomNode(v: object): boolean {
  const n = v as { nodeType?: unknown; nodeName?: unknown };
  return typeof n.nodeType === "number" && typeof n.nodeName === "string";
}

/**
 * Turns a value into plain JSON data. Functions, symbols, undefined, React
 * elements, DOM nodes and cycles are left out. A value seen twice but not
 * in a cycle stays.
 */
export function plain(v: unknown, stack: object[] = [], depth = 0): unknown {
  if (v === null || typeof v === "boolean" || typeof v === "string") return v;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "bigint") return v.toString();
  if (typeof v !== "object") return LEFT_OUT;
  if (stack.includes(v) || isReactElement(v) || isDomNode(v)) return LEFT_OUT;
  if (depth >= MAX_DEPTH) return "…";
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString();
  if (v instanceof RegExp) return String(v);
  stack.push(v);
  try {
    if (Array.isArray(v) || v instanceof Set) {
      const out: unknown[] = [];
      for (const item of v) {
        if (out.length >= MAX_ITEMS) break;
        const p = plain(item, stack, depth + 1);
        if (p !== LEFT_OUT) out.push(p);
      }
      return out;
    }
    const entries: Array<[string, unknown]> =
      v instanceof Map ? [...v].map(([k, x]) => [String(k), x]) : Object.keys(v).map((k) => [k, undefined]);
    const out: Record<string, unknown> = {};
    let n = 0;
    for (const [k, given] of entries) {
      if (n >= MAX_ITEMS) break;
      let item = given;
      if (!(v instanceof Map)) {
        try {
          item = (v as Record<string, unknown>)[k];
        } catch {
          continue;
        }
      }
      const p = plain(item, stack, depth + 1);
      if (p === LEFT_OUT) continue;
      out[k] = p;
      n++;
    }
    return out;
  } finally {
    stack.pop();
  }
}

/** One component's props as capped JSON. */
export function propsJson(props: unknown, cap = PROPS_CAP): { json: string; cut: boolean } {
  const p = plain(props);
  const { text, cut } = cutBytes(JSON.stringify(p === LEFT_OUT ? {} : p) ?? "{}", cap);
  return { json: text, cut };
}

/**
 * The props of the nearest components around an element, innermost first,
 * at most MAX_COMPONENTS. A memo wrapper and the component it wraps count
 * once. Empty when the element has no React fiber.
 */
export function propsOf(el: Element): ComponentProps[] {
  const out: ComponentProps[] = [];
  let lastProps: unknown = LEFT_OUT;
  let guard = 0;
  for (let f = fiberOf(el); f && out.length < MAX_COMPONENTS && guard < 500; f = f.return ?? null, guard++) {
    if (!isComponent(f)) continue;
    const comp = nameOfType(f.type) ?? "Anonymous";
    // A memo or forwardRef wrapper has the props, or the name, of the component inside it.
    if (f.memoizedProps === lastProps || out.at(-1)?.comp === comp) continue;
    lastProps = f.memoizedProps;
    const { json, cut } = propsJson(f.memoizedProps ?? {});
    const entry: ComponentProps = { comp, json, cut };
    const s = f._debugSource;
    if (s?.fileName && s.lineNumber) entry.src = `${s.fileName}:${s.lineNumber}:${s.columnNumber ?? 1}`;
    out.push(entry);
  }
  return out;
}
