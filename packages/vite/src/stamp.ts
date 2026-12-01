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
 * True for a bare import specifier, such as "@mui/material" or "@/ui": not
 * relative, not absolute, and with no scheme such as "virtual:" or "node:".
 */
export function isBare(spec: string): boolean {
  return spec !== "" && !/^(\.|\/|\\|\0|[a-zA-Z][\w+.-]*:)/.test(spec);
}

/** React itself: Fragment, StrictMode, Suspense and Profiler reject or ignore unknown props. */
const fromReact = (spec: string) => /^react(-dom)?(\/|$)/.test(spec);

/** The import specifier of each value binding that code imports from a bare specifier, by local name. */
function bareImports(ast: Node): Map<string, string> {
  const out = new Map<string, string>();
  const body = ((ast.program as Node | undefined)?.body as Node[] | undefined) ?? [];
  for (const d of body) {
    if (d.type !== "ImportDeclaration" || d.importKind === "type") continue;
    const spec = (d.source as Node).value;
    if (typeof spec !== "string" || !isBare(spec) || fromReact(spec)) continue;
    for (const s of (d.specifiers as Node[]) ?? []) {
      if (s.importKind === "type") continue;
      const local = (s.local as Node).name;
      if (typeof local === "string") out.set(local, spec);
    }
  }
  return out;
}

/**
 * The name at the root of a component's JSX name: "WaButton" for
 * `<WaButton>`, "Dialog" for `<Dialog.Root>`. It returns "" for a host
 * element and for a namespaced name such as `<svg:rect>`.
 */
function componentRoot(opening: Node): string {
  let name = opening.name as Node;
  if (name.type === "JSXIdentifier") return typeof name.name === "string" && !/^[a-z]/.test(name.name) ? name.name : "";
  while (name.type === "JSXMemberExpression") name = name.object as Node;
  return name.type === "JSXIdentifier" && typeof name.name === "string" ? name.name : "";
}

export interface StampOptions {
  /**
   * Says whether a bare import specifier names a package, and not the app's
   * own code through an alias such as "@/components". stamp() asks only
   * about a specifier that a JSX element uses, and never about react or
   * react-dom. Default: each bare specifier names a package. Set to null to
   * stamp host elements only.
   */
  isPackage?: ((spec: string) => boolean | Promise<boolean>) | null;
}

/**
 * Adds the two attributes to each host JSX element of code, and to each JSX
 * element whose component comes from a package (see StampOptions). `file`
 * is the path that the stamp names, relative to the Vite root, such as
 * "src/pages/Invoices.tsx". It returns null when code has no element to
 * stamp. A file that does not parse is left alone: Vite reports the syntax
 * error itself.
 *
 * A component from a package gets the stamp of its usage site, which is the
 * line that the person can change. When the component passes `data-*`
 * props on to its root element, the stamp reaches the page.
 */
export async function stamp(code: string, file: string, opts: StampOptions = {}): Promise<Stamped | null> {
  if (!code.includes("<")) return null;
  const ast = parseJsx(code);
  if (!ast) return null;
  const base = (file.split("/").pop() ?? file).replace(/\.[^.]+$/, "");
  const imports = opts.isPackage === null ? new Map<string, string>() : bareImports(ast);
  // The elements to stamp, with their component. A component element waits
  // for the answer about its import specifier.
  const found: Array<{ opening: Node; comp: string; spec: string }> = [];
  const visit = (n: Node, comp: string) => {
    const named = componentName(n, base);
    if (named) comp = named;
    if (n.type === "JSXOpeningElement" && !hasAttr(n, SRC_ATTR)) {
      if (hostTag(n)) found.push({ opening: n, comp, spec: "" });
      else {
        const spec = imports.get(componentRoot(n));
        if (spec) found.push({ opening: n, comp, spec });
      }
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
  const specs = [...new Set(found.map((f) => f.spec).filter(Boolean))];
  const ask = opts.isPackage ?? (() => true);
  const answers = await Promise.all(specs.map(async (spec) => [spec, await ask(spec)] as const));
  const packages = new Set(answers.filter(([, yes]) => yes).map(([spec]) => spec));
  const s = new MagicString(code);
  let count = 0;
  for (const { opening, comp, spec } of found) {
    if (spec && !packages.has(spec)) continue;
    const loc = opening.loc!.start;
    let attrs = ` ${SRC_ATTR}="${attrText(`${file}:${loc.line}:${loc.column + 1}`)}"`;
    if (comp) attrs += ` ${COMP_ATTR}="${attrText(comp)}"`;
    // After the name and its type arguments, as in `<Select<Row> …>`.
    const after = (opening.typeArguments ?? opening.typeParameters ?? opening.name) as Node;
    s.appendLeft(after.end!, attrs);
    count++;
  }
  if (count === 0) return null;
  return { code: s.toString(), map: s.generateMap({ hires: true, source: file, includeContent: true }), count };
}
