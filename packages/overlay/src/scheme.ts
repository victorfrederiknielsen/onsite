// The page's scheme, as the overlay detects it (Graphite, "How Onsite picks
// a scheme"). The overlay reads the solid background that the page paints
// under the dock, walking up to the first opaque element. Luminance under
// 0.4 is dark. With no solid background it follows prefers-color-scheme.
// It only reads the page; it never sets anything on it.

import type { Scheme } from "@onsite/core";

/** A colour as red, green and blue from 0 to 255, and alpha from 0 to 1. */
export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

const num = (s: string, scale: number) =>
  s.endsWith("%") ? (Number.parseFloat(s) / 100) * scale : Number.parseFloat(s);

/**
 * Parses a CSS colour as getComputedStyle returns it: `rgb()`, `rgba()`,
 * hex, `transparent` or `color(srgb …)`. For `oklch()`, `oklab()`,
 * `lab()` and `lch()` it returns a grey of the same lightness. Null when
 * it cannot tell.
 */
export function parseColor(input: string): Rgba | null {
  const s = input.trim().toLowerCase();
  if (s === "" || s === "transparent" || s === "none") return { r: 0, g: 0, b: 0, a: 0 };
  if (s.startsWith("#")) {
    const hex = s.slice(1);
    const full =
      hex.length === 3 || hex.length === 4
        ? [...hex].map((c) => c + c).join("")
        : hex.length === 6 || hex.length === 8
          ? hex
          : "";
    if (!full || /[^0-9a-f]/.test(full)) return null;
    const n = (i: number) => Number.parseInt(full.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: full.length === 8 ? n(6) / 255 : 1 };
  }
  const m = /^([a-z]+)\((.*)\)$/.exec(s);
  if (!m) return null;
  const [, fn = "", body = ""] = m;
  const [main = "", alphaPart] = body.split("/");
  const parts = main.replace(/,/g, " ").trim().split(/\s+/);
  let a = 1;
  if (alphaPart !== undefined) a = num(alphaPart.trim(), 1);
  else if ((fn === "rgba" || fn === "rgb") && parts.length === 4) a = num(parts[3] ?? "1", 1);
  if (Number.isNaN(a)) a = 1;
  if (fn === "rgb" || fn === "rgba") {
    const [r, g, b] = parts.slice(0, 3).map((p) => num(p, 255));
    if (r === undefined || g === undefined || b === undefined || [r, g, b].some(Number.isNaN)) return null;
    return { r, g, b, a };
  }
  if (fn === "color" && parts[0] === "srgb") {
    const [r, g, b] = parts.slice(1, 4).map((p) => num(p, 1) * 255);
    if (r === undefined || g === undefined || b === undefined || [r, g, b].some(Number.isNaN)) return null;
    return { r, g, b, a };
  }
  // Perceptual spaces: a grey of the same lightness is enough for dark or light.
  let l = Number.NaN;
  if (fn === "oklch" || fn === "oklab") l = num(parts[0] ?? "", 1);
  if (fn === "lab" || fn === "lch") l = num(parts[0] ?? "", 100) / 100;
  if (Number.isNaN(l)) return null;
  const v = Math.round(Math.max(0, Math.min(1, fn.startsWith("ok") ? l ** 3 : labToY(l))) ** (1 / 2.2) * 255);
  return { r: v, g: v, b: v, a };
}

/** CIE lightness (0 to 1) to relative luminance. */
function labToY(l: number): number {
  const L = l * 100;
  return L > 8 ? ((L + 16) / 116) ** 3 : L / 903.3;
}

/** The relative luminance of a colour, from 0 (black) to 1 (white), as WCAG defines it. */
export function luminance(c: Rgba): number {
  const lin = (v: number) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
}

/** Below this luminance a page is dark. */
export const DARK_BELOW = 0.4;

/** What scheme detection needs from the page. */
export interface SchemeEnv {
  doc: Document;
  /** The point under the dock, in viewport pixels. */
  point(): { x: number; y: number };
  /** The overlay's own host, which detection looks through. */
  host?: Element | null;
}

function systemScheme(): Scheme {
  try {
    return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  } catch {
    return "light";
  }
}

/** The page's element under a point, without the overlay's own host. */
function elementUnder(env: SchemeEnv): Element | null {
  const { x, y } = env.point();
  const all = typeof env.doc.elementsFromPoint === "function" ? env.doc.elementsFromPoint(x, y) : [];
  for (const el of all) if (el !== env.host && !env.host?.contains(el)) return el;
  return env.doc.body ?? env.doc.documentElement;
}

/**
 * The page's scheme under the dock: the first element, from the one under
 * the point up to `html`, whose background is opaque decides it. With no
 * opaque background, the system's prefers-color-scheme decides.
 */
export function detectScheme(env: SchemeEnv): Scheme {
  const view = env.doc.defaultView ?? window;
  const html = env.doc.documentElement;
  const body = env.doc.body;
  const opaque = (el: Element | null) => {
    if (!el) return null;
    const c = parseColor(view.getComputedStyle(el).backgroundColor);
    return c && c.a >= 0.99 ? c : null;
  };
  const verdict = (c: Rgba) => (luminance(c) < DARK_BELOW ? "dark" : "light");
  for (let el = elementUnder(env); el && el !== html; el = el.parentElement) {
    const c = opaque(el);
    if (c) return verdict(c);
  }
  // Below the body's box, the browser paints the canvas with html's
  // background, or with the body's when html has none.
  const root = opaque(html) ?? opaque(body);
  return root ? verdict(root) : systemScheme();
}

/**
 * Watches the page and calls back with its scheme each time it may have
 * changed: `class`, `data-theme` or `style` on `html` or `body`, a route
 * change (pushState, replaceState, popstate), a change of
 * prefers-color-scheme, and when `recheck()` is called. It calls back only
 * when the scheme differs from the last one. Returns a stop function.
 */
export function watchScheme(
  env: SchemeEnv,
  cb: (s: Scheme) => void,
): { scheme: Scheme; recheck: () => void; stop: () => void } {
  const view = env.doc.defaultView ?? window;
  let last = detectScheme(env);
  let pending = 0;
  const check = () => {
    pending = 0;
    const s = detectScheme(env);
    if (s !== last) {
      last = s;
      handle.scheme = s;
      cb(s);
    }
  };
  // A route change renders the new page a moment later: read now, and again soon.
  const soon = () => {
    if (!pending) pending = view.setTimeout(check, 0);
    view.setTimeout(check, 300);
  };
  const mo = new view.MutationObserver(soon);
  const watch = (el: Element | null) =>
    el && mo.observe(el, { attributes: true, attributeFilter: ["class", "data-theme", "style"] });
  watch(env.doc.documentElement);
  watch(env.doc.body);
  const unroute = onRoute(view, soon);
  let mql: MediaQueryList | null = null;
  try {
    mql = view.matchMedia("(prefers-color-scheme: dark)");
    mql.addEventListener?.("change", soon);
  } catch {
    mql = null;
  }
  const handle = {
    scheme: last,
    recheck: soon,
    stop() {
      mo.disconnect();
      unroute();
      mql?.removeEventListener?.("change", soon);
      if (pending) view.clearTimeout(pending);
    },
  };
  return handle;
}

const ROUTE_EVENT = "onsite:route";
const patched = new WeakSet<History>();

/**
 * Calls back on each route change. It wraps `history.pushState` and
 * `replaceState` once, so they also send an event; the app's own calls
 * work as before.
 */
export function onRoute(view: Window, cb: () => void): () => void {
  const hist = view.history;
  if (hist && !patched.has(hist)) {
    patched.add(hist);
    for (const name of ["pushState", "replaceState"] as const) {
      const orig = hist[name];
      hist[name] = function (this: History, ...args: Parameters<History["pushState"]>) {
        const out = orig.apply(this, args);
        view.dispatchEvent(new Event(ROUTE_EVENT));
        return out;
      };
    }
  }
  view.addEventListener(ROUTE_EVENT, cb);
  view.addEventListener("popstate", cb);
  return () => {
    view.removeEventListener(ROUTE_EVENT, cb);
    view.removeEventListener("popstate", cb);
  };
}
