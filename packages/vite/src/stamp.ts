// The source stamp. It adds SRC_ATTR and COMP_ATTR to each host JSX
// element, so a click in the page finds the file, line and column that wrote
// the element, and its component. React 19 has no _debugSource, so the stamp
// must come from a build step. Ported from Loupe (T-194).

import { parse } from "@babel/parser";
import { COMP_ATTR, SRC_ATTR } from "@onsite/core";
import MagicString from "magic-string";

export interface Stamped {
  code: string;
  map: ReturnType<MagicString["generateMap"]>;
  /** How many elements got a stamp. */
  count: number;
}

// A small view of Babel's AST: only what the walk reads.
interface Node {
  type: string;
  start?: number | null;
  end?: number | null;
  loc?: { start: { line: number; column: number } } | null;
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

function isNode(v: unknown): v is Node {
  return typeof v === "object" && v !== null && typeof (v as { type?: unknown }).type === "string";
}

const capital = (s: string) => /^[A-Z]/.test(s);

/** Names the component that a declaration defines, or "". */
function componentName(n: Node, fileBase: string): string {
  if (n.type === "FunctionDeclaration") {
    const id = n.id as Node | null;
    if (id && typeof id.name === "string" && capital(id.name)) return id.name;
  }
  if (n.type === "VariableDeclarator") {
    const id = n.id as Node;
    const init = n.init as Node | null;
    if (id.type === "Identifier" && typeof id.name === "string" && capital(id.name) && init) {
      if (["ArrowFunctionExpression", "FunctionExpression", "CallExpression"].includes(init.type)) return id.name;
    }
  }
  if (n.type === "ExportDefaultDeclaration") {
    const d = n.declaration as Node;
    if ((d.type === "FunctionDeclaration" && !d.id) || d.type === "ArrowFunctionExpression") return fileBase;
  }
  return "";
}

/** Returns the tag of a host element (a lower-case name), or "". */
function hostTag(opening: Node): string {
  const name = opening.name as Node;
  if (name.type !== "JSXIdentifier" || typeof name.name !== "string") return "";
  return /^[a-z]/.test(name.name) ? name.name : "";
}

function hasAttr(opening: Node, attr: string): boolean {
  for (const a of (opening.attributes as Node[]) ?? []) {
    if (a.type === "JSXAttribute" && (a.name as Node).type === "JSXIdentifier" && (a.name as Node).name === attr)
      return true;
  }
  return false;
}

const attrText = (s: string) =>
  s.replace(/[&"<>]/g, (c) => ({ "&": "&amp;", '"': "&quot;", "<": "&lt;", ">": "&gt;" })[c]!);

/** Parses JSX and TypeScript, or returns null when the code does not parse. */
export function parseJsx(code: string): Node | null {
  try {
    return parse(code, {
      sourceType: "module",
      plugins: ["jsx", "typescript"],
      errorRecovery: false,
    }) as unknown as Node;
  } catch {
    return null;
  }
}

/**
 * Adds the two attributes to each host JSX element of code. `file` is the
 * path that the stamp names, relative to the Vite root, such as
 * "src/pages/Invoices.tsx". It returns null when code has no host element to
 * stamp. A file that does not parse is left alone: Vite reports the syntax
 * error itself.
 */
export function stamp(code: string, file: string): Stamped | null {
  if (!code.includes("<")) return null;
  const ast = parseJsx(code);
  if (!ast) return null;
  const base = (file.split("/").pop() ?? file).replace(/\.[^.]+$/, "");
  const s = new MagicString(code);
  let count = 0;
  const visit = (n: Node, comp: string) => {
    const named = componentName(n, base);
    if (named) comp = named;
    if (n.type === "JSXOpeningElement" && hostTag(n) && !hasAttr(n, SRC_ATTR)) {
      const name = n.name as Node;
      const loc = n.loc!.start;
      let attrs = ` ${SRC_ATTR}="${attrText(`${file}:${loc.line}:${loc.column + 1}`)}"`;
      if (comp) attrs += ` ${COMP_ATTR}="${attrText(comp)}"`;
      s.appendLeft(name.end!, attrs);
      count++;
    }
    for (const key of Object.keys(n)) {
      if (skipKeys.has(key)) continue;
      const v = n[key];
      if (Array.isArray(v)) {
        for (const c of v) if (isNode(c)) visit(c, comp);
      } else if (isNode(v)) {
        visit(v, comp);
      }
    }
  };
  visit(ast, "");
  if (count === 0) return null;
  return { code: s.toString(), map: s.generateMap({ hires: true, source: file, includeContent: true }), count };
}
