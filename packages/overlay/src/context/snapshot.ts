// The page snapshot: what the person sees, taken in their own browser, so
// it works behind a login. It holds the route, the title, the viewport, the
// detected scheme, a text outline of the visible page and the visible text.
// The overlay's own host is left out. It only reads the page.

import type { PageSnapshot, Scheme } from "@onsite/core";
import { SNAPSHOT_TEXT_CAP } from "@onsite/core";
import { cutBytes } from "./cut.ts";

export interface SnapshotOptions {
  /** Default: the global document. */
  doc?: Document;
  /** The overlay's host element, left out of the snapshot. */
  host?: Element | null;
  /** The page's detected scheme. Default "light". */
  scheme?: Scheme;
}

/** Elements whose content is never page text. */
const SKIP = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "TEMPLATE",
  "HEAD",
  "META",
  "LINK",
  "svg",
  "SVG",
  "IFRAME",
  "OBJECT",
]);

/** Elements that start a new line of text. */
const BLOCK = new Set([
  "ADDRESS",
  "ARTICLE",
  "ASIDE",
  "BLOCKQUOTE",
  "BODY",
  "DD",
  "DETAILS",
  "DIALOG",
  "DIV",
  "DL",
  "DT",
  "FIELDSET",
  "FIGCAPTION",
  "FIGURE",
  "FOOTER",
  "FORM",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "HEADER",
  "HR",
  "LI",
  "MAIN",
  "NAV",
  "OL",
  "P",
  "PRE",
  "SECTION",
  "SUMMARY",
  "TABLE",
  "TD",
  "TH",
  "TR",
  "UL",
]);

const LANDMARK_TAGS: Record<string, string> = {
  HEADER: "header",
  NAV: "nav",
  MAIN: "main",
  ASIDE: "aside",
  FOOTER: "footer",
  FORM: "form",
  DIALOG: "dialog",
};
const LANDMARK_ROLES = new Set([
  "banner",
  "navigation",
  "main",
  "complementary",
  "contentinfo",
  "region",
  "search",
  "form",
  "dialog",
  "alertdialog",
  "toolbar",
  "tablist",
  "menu",
  "group",
]);

const MAX_NAME = 80;
const MAX_LINES = 400;
const MAX_INLINE = 6;

const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const short = (s: string) => (s.length > MAX_NAME ? `${s.slice(0, MAX_NAME - 1)}…` : s);

/** A view of the page that remembers which elements are visible. */
class Page {
  private readonly seen = new Map<Element, boolean>();
  private readonly view: Window;
  private readonly w: number;
  private readonly h: number;

  constructor(
    readonly doc: Document,
    private readonly host: Element | null,
  ) {
    this.view = doc.defaultView ?? window;
    this.w = this.view.innerWidth;
    this.h = this.view.innerHeight;
  }

  /**
   * True when the element shows: not skipped, not hidden by an attribute
   * or by CSS, and, when it has a size, inside the viewport. An element
   * with no size (such as a wrapper) is not judged by its box.
   */
  visible(el: Element): boolean {
    const known = this.seen.get(el);
    if (known !== undefined) return known;
    let ok = true;
    if (el === this.host || SKIP.has(el.tagName)) ok = false;
    else if (el.hasAttribute("hidden") || el.getAttribute("aria-hidden") === "true") ok = false;
    else {
      const st = this.view.getComputedStyle(el);
      if (st.display === "none" || st.visibility === "hidden" || st.visibility === "collapse") ok = false;
      else {
        const r = el.getBoundingClientRect();
        const sized = r.width > 0 || r.height > 0;
        if (sized && (r.bottom < 0 || r.right < 0 || r.top > this.h || r.left > this.w)) ok = false;
      }
    }
    if (ok && el.parentElement && el.parentElement !== this.doc.documentElement) ok = this.visible(el.parentElement);
    this.seen.set(el, ok);
    return ok;
  }

  kids(el: Element): Element[] {
    return [...el.children].filter((k) => this.visible(k));
  }
}

function roleOf(el: Element): string {
  const explicit = el.getAttribute("role");
  if (explicit) return explicit.split(/\s+/)[0] ?? "";
  const tag = el.tagName;
  if (/^H[1-6]$/.test(tag)) return "heading";
  if (tag === "BUTTON" || tag === "SUMMARY") return "button";
  if (tag === "A" && el.hasAttribute("href")) return "link";
  if (tag === "TABLE") return "table";
  if (tag === "UL" || tag === "OL") return "list";
  if (tag === "SELECT") return "combobox";
  if (tag === "TEXTAREA") return "textbox";
  if (tag === "IMG") return el.getAttribute("alt") ? "img" : "";
  if (tag === "INPUT") {
    const t = (el as HTMLInputElement).type;
    if (["button", "submit", "reset"].includes(t)) return "button";
    if (t === "hidden") return "";
    if (t === "search") return "searchbox";
    if (t === "checkbox") return "checkbox";
    if (t === "radio") return "radio";
    return "textbox";
  }
  return "";
}

/** A short accessible name: aria-label, the label of a field, the text, then title. */
function nameOf(el: Element): string {
  const aria = clean(el.getAttribute("aria-label"));
  if (aria) return short(aria);
  const by = el.getAttribute("aria-labelledby");
  if (by) {
    const t = clean(
      by
        .split(/\s+/)
        .map((id) => el.ownerDocument.getElementById(id)?.textContent ?? "")
        .join(" "),
    );
    if (t) return short(t);
  }
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
    const label = clean(el.labels?.[0]?.textContent);
    if (label) return short(label);
    const ph = clean(el.getAttribute("placeholder"));
    if (ph) return short(ph);
    if (el instanceof HTMLInputElement && ["button", "submit", "reset"].includes(el.type))
      return short(clean(el.value));
    return short(clean(el.getAttribute("name")));
  }
  if (el.tagName === "IMG") return short(clean(el.getAttribute("alt")));
  const text = clean(el.textContent);
  if (text) return short(text);
  return short(clean(el.getAttribute("title")));
}

function landmarkOf(el: Element, role: string): string {
  const tagName = LANDMARK_TAGS[el.tagName];
  const named = clean(el.getAttribute("aria-label"));
  if (role && LANDMARK_ROLES.has(role)) return named ? `${role} "${short(named)}"` : role;
  if (tagName) return named ? `${tagName} "${short(named)}"` : tagName;
  if (el.tagName === "SECTION" && named) return `region "${short(named)}"`;
  return "";
}

/** A sibling's shape: its tag and its first two classes. */
function signature(el: Element): string {
  const cls = [...el.classList].slice(0, 2).join(".");
  return el.tagName.toLowerCase() + (cls ? `.${cls}` : "");
}

/** Builds the outline line by line, up to a limit. */
class Outline {
  readonly lines: string[] = [];
  full = false;

  constructor(private readonly page: Page) {}

  add(depth: number, text: string) {
    if (this.lines.length >= MAX_LINES) {
      this.full = true;
      return;
    }
    this.lines.push(`${"  ".repeat(depth)}${text}`);
  }

  children(el: Element, depth: number) {
    const kids = this.page.kids(el);
    // Siblings of the same shape, three or more, are repeated items: one line with the count.
    const groups = new Map<string, Element[]>();
    for (const k of kids) {
      const sig = signature(k);
      const g = groups.get(sig);
      if (g) g.push(k);
      else groups.set(sig, [k]);
    }
    const done = new Set<string>();
    for (const k of kids) {
      const sig = signature(k);
      const group = groups.get(sig) ?? [k];
      if (group.length < 3 || !this.repeatable(k)) {
        this.element(k, depth);
        continue;
      }
      if (done.has(sig)) continue;
      done.add(sig);
      this.repeated(group, sig, depth);
    }
  }

  /** Landmarks and headings are not folded into repeated items. */
  private repeatable(el: Element): boolean {
    const role = roleOf(el);
    return role !== "heading" && !landmarkOf(el, role);
  }

  private repeated(group: Element[], sig: string, depth: number) {
    const role = roleOf(group[0]!);
    if (role === "button" || role === "link") {
      const names = group.slice(0, MAX_INLINE).map((g) => `"${nameOf(g)}"`);
      if (group.length > MAX_INLINE) names.push("…");
      this.add(depth, `${role}s: ${group.length} (${names.join(", ")})`);
      return;
    }
    this.add(depth, `repeated ${sig}: ${group.length} items, the first:`);
    this.element(group[0]!, depth + 1);
  }

  element(el: Element, depth: number) {
    const role = roleOf(el);
    const landmark = landmarkOf(el, role);
    if (landmark) {
      this.add(depth, landmark);
      this.children(el, depth + 1);
      return;
    }
    switch (role) {
      case "heading": {
        const level = /^H([1-6])$/.exec(el.tagName)?.[1] ?? el.getAttribute("aria-level") ?? "2";
        this.add(depth, `h${level}: ${nameOf(el)}`);
        return;
      }
      case "button":
      case "link":
      case "checkbox":
      case "radio":
      case "combobox":
      case "img":
        this.add(depth, `${role === "img" ? "image" : role}: ${nameOf(el)}`);
        return;
      case "textbox":
      case "searchbox":
        this.add(depth, `${role === "searchbox" ? "search field" : "field"}: ${nameOf(el)}`);
        return;
      case "table":
      case "grid": {
        const rows = el.querySelectorAll("tbody tr, [role=row]").length || el.querySelectorAll("tr").length;
        const head = [...el.querySelectorAll("th, [role=columnheader]")].slice(0, 8).map((c) => clean(c.textContent));
        this.add(depth, `table: ${rows} rows${head.length ? ` (${head.filter(Boolean).join(" · ")})` : ""}`);
        return;
      }
      case "list": {
        const items = [...el.children].filter((c) => c.tagName === "LI" || c.getAttribute("role") === "listitem");
        const leaves = items.map((i) => {
          const only = this.page.kids(i);
          return only.length === 1 && ["link", "button"].includes(roleOf(only[0]!)) ? only[0]! : null;
        });
        if (items.length && leaves.every(Boolean)) {
          const names = leaves.slice(0, MAX_INLINE).map((l) => `"${nameOf(l!)}"`);
          if (items.length > MAX_INLINE) names.push("…");
          this.add(depth, `list: ${items.length} items (${names.join(", ")})`);
          return;
        }
        this.add(depth, `list: ${items.length} items${items.length > 1 ? ", the first:" : ""}`);
        if (items[0] && this.page.visible(items[0])) this.children(items[0], depth + 1);
        return;
      }
    }
    this.children(el, depth);
  }
}

/** The visible text, one line per block, cells joined with " · ". */
function visibleText(page: Page): string {
  const doc = page.doc;
  const body = doc.body;
  if (!body) return "";
  const walker = doc.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  const out: string[] = [];
  let lastBlock: Element | null = null;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = clean(n.nodeValue);
    const parent = n.parentElement;
    if (!text || !parent || !page.visible(parent)) continue;
    let block: Element | null = parent;
    while (block && !BLOCK.has(block.tagName)) block = block.parentElement;
    if (out.length && block !== lastBlock) {
      const sameRow = block?.parentElement && block.parentElement === lastBlock?.parentElement;
      out.push(sameRow && (block?.tagName === "TD" || block?.tagName === "TH") ? " · " : "\n");
    } else if (out.length) out.push(" ");
    out.push(text);
    lastBlock = block;
  }
  return out
    .join("")
    .replace(/ *\n */g, "\n")
    .replace(/\n{2,}/g, "\n");
}

/** Takes the page snapshot. */
export function snapshot(opts: SnapshotOptions = {}): PageSnapshot {
  const doc = opts.doc ?? document;
  const view = doc.defaultView ?? window;
  const page = new Page(doc, opts.host ?? null);
  const outline = new Outline(page);
  if (doc.body) outline.children(doc.body, 0);
  const o = cutBytes(outline.lines.join("\n"), SNAPSHOT_TEXT_CAP);
  const t = cutBytes(visibleText(page), SNAPSHOT_TEXT_CAP);
  const loc = view.location;
  return {
    route: loc.pathname + loc.search + loc.hash,
    title: doc.title,
    viewport: { w: view.innerWidth, h: view.innerHeight },
    scheme: opts.scheme ?? "light",
    outline: o.text,
    text: t.text,
    cut: o.cut || t.cut || outline.full,
  };
}
