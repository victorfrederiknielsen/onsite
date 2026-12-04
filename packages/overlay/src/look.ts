// A look: the overlay draws the page to pictures for the agent, in the
// person's own tab, so it works behind their login and with the page's
// state. modern-screenshot draws a copy of the DOM; it never changes the
// app's elements. Onsite's own host is left out of the copy, and the
// library's helper frame lives in Onsite's shadow root, not in the page.
//
// One look holds: the window as the person sees it, with the selected
// elements outlined in orange (drawn on the picture), and a close-up at 2×
// of each selected element, up to three. A part that cannot be drawn,
// such as an image or a frame from another origin, a video or a tainted
// canvas, becomes a grey box marked "not drawn".

import type { LookImage, LookRequest, NotDrawn } from "@onsite/core";
import { LOOK_ELEMENTS_MAX, LOOK_MAX_W, LOOK_QUALITY, SRC_ATTR } from "@onsite/core";
import { createContext, destroyContext, domToCanvas } from "modern-screenshot";

/** The orange of a selected element's outline on the picture. */
export const OUTLINE = "#f2842b";
/** The space around an element in its close-up, in CSS pixels. */
const CLOSE_MARGIN = 8;
/** The scale of a close-up. */
const CLOSE_SCALE = 2;
/** The tallest picture, in pixels. */
const MAX_H = 4000;
/** How long the library waits for an image or a font, in milliseconds. */
const FETCH_WAIT = 5000;

/** A box in viewport pixels. */
interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The window's size, without scroll bars. */
export function windowSize(): { w: number; h: number } {
  const d = document.documentElement;
  return { w: d?.clientWidth || innerWidth, h: d?.clientHeight || innerHeight };
}

const toRect = (r: DOMRect): Rect => ({ left: r.left, top: r.top, width: r.width, height: r.height });

/** The part of a box inside the window, or null when none is. */
function inWindow(r: Rect, v: { w: number; h: number }): Rect | null {
  const left = Math.max(0, r.left);
  const top = Math.max(0, r.top);
  const right = Math.min(v.w, r.left + r.width);
  const bottom = Math.min(v.h, r.top + r.height);
  return right > left && bottom > top ? { left, top, width: right - left, height: bottom - top } : null;
}

/** True when a URL is from another origin and not inline data. */
function foreign(src: string): boolean {
  if (!src) return false;
  try {
    const u = new URL(src, location.href);
    if (u.protocol === "data:" || u.protocol === "blob:") return false;
    return u.origin !== location.origin;
  } catch {
    return false;
  }
}

/**
 * Why an element cannot be drawn, or null when it can. The checks only
 * read: no check adds a context or a listener to the app's elements.
 */
export function notDrawnKind(el: Element): NotDrawn | null {
  if (el instanceof HTMLImageElement) {
    return foreign(el.currentSrc || el.src) && !el.crossOrigin ? "image" : null;
  }
  if (el instanceof HTMLVideoElement) {
    const src = el.currentSrc || el.src;
    if (!src && !el.poster) return null;
    return foreign(src) && !el.crossOrigin ? "video" : null;
  }
  if (el instanceof HTMLCanvasElement) {
    if (el.width === 0 || el.height === 0) return null;
    try {
      el.toDataURL("image/png", 0);
      return null;
    } catch {
      return "canvas";
    }
  }
  const tag = el.localName;
  if (tag === "iframe" || tag === "frame") {
    try {
      return (el as HTMLIFrameElement).contentDocument?.documentElement ? null : "frame";
    } catch {
      return "frame";
    }
  }
  return tag === "embed" || tag === "object" ? "frame" : null;
}

/** The parts in the window that cannot be drawn, with their boxes. */
export function notDrawnParts(host: Element | null, v = windowSize()): Array<{ kind: NotDrawn; rect: Rect }> {
  const out: Array<{ kind: NotDrawn; rect: Rect }> = [];
  for (const el of document.querySelectorAll("img, video, canvas, iframe, frame, embed, object")) {
    if (host?.contains(el)) continue;
    const rect = toRect(el.getBoundingClientRect());
    if (!inWindow(rect, v)) continue;
    const kind = notDrawnKind(el);
    if (kind) out.push({ kind, rect });
  }
  return out;
}

/**
 * The selected elements of a look: for each stamp, its first element in the
 * page outside Onsite's host, up to LOOK_ELEMENTS_MAX. `no` is the stamp's
 * place in the ask's selection, from 1.
 */
export function lookElements(
  stamps: readonly string[],
  host: Element | null,
): Array<{ stamp: string; no: number; el: Element }> {
  const out: Array<{ stamp: string; no: number; el: Element }> = [];
  for (const [i, stamp] of stamps.entries()) {
    if (out.length >= LOOK_ELEMENTS_MAX) break;
    if (out.some((x) => x.stamp === stamp)) continue;
    const el = [...document.querySelectorAll(`[${SRC_ATTR}="${CSS.escape(stamp)}"]`)].find(
      (x) => x !== host && !host?.contains(x),
    );
    if (el) out.push({ stamp, no: i + 1, el });
  }
  return out;
}

/** The page's background colour: the root's, else the body's (which paints the canvas), else white. */
function pageBackground(): string {
  const clear = (c: string) => c === "" || c === "transparent" || /^rgba\(.*,\s*0\)$/.test(c);
  for (const el of [document.documentElement, document.body]) {
    if (!el) continue;
    const c = getComputedStyle(el).backgroundColor;
    if (!clear(c)) return c;
  }
  return "#ffffff";
}

/**
 * The library's helper frame, in Onsite's shadow root. The library would
 * put its own into the page's body; with this one ready, it uses it.
 */
function helperFrame(home: ShadowRoot | Element): HTMLIFrameElement {
  const f = document.createElement("iframe");
  f.setAttribute("aria-hidden", "true");
  f.tabIndex = -1;
  f.width = "0";
  f.height = "0";
  f.style.cssText = "position:fixed;visibility:hidden;width:0;height:0;border:0;pointer-events:none;";
  home.appendChild(f);
  return f;
}

/** The options of one drawing. */
interface Draw {
  node: Element;
  scale: number;
  width?: number;
  height?: number;
  /** The window's scroll, for a drawing of the whole window. */
  scroll?: { x: number; y: number };
  host: Element | null;
  home: ShadowRoot | Element;
  background: string;
}

/**
 * Draws a node to a canvas with modern-screenshot. For the window, the
 * copy of the root moves up and left by the scroll, so fixed and sticky
 * parts sit where the person sees them. A scroll area inside the page keeps
 * its scroll.
 */
async function draw(o: Draw): Promise<HTMLCanvasElement> {
  const root = o.scroll !== undefined;
  const ctx = await createContext(o.node, {
    scale: o.scale,
    ...(o.width ? { width: o.width } : {}),
    ...(o.height ? { height: o.height } : {}),
    backgroundColor: o.background,
    timeout: FETCH_WAIT,
    features: { restoreScrollPosition: true },
    filter: (n) => n !== o.host,
    ...(root
      ? {
          style: {
            marginTop: `${-o.scroll!.y}px`,
            marginLeft: `${-o.scroll!.x}px`,
            position: "relative",
            display: "flow-root",
          },
          // The library moves the root's children by the window's scroll, as for
          // any scroll area: the margin above does that already, so take it back.
          onCloneNode: (clone: Node) => {
            if (!(clone instanceof Element)) return;
            for (const kid of clone.children) {
              const live = kid.nodeName === "BODY" ? document.body : kid.nodeName === "HEAD" ? document.head : null;
              const t = live ? getComputedStyle(live).transform : "none";
              (kid as HTMLElement).style.transform = t === "none" ? "" : t;
            }
          },
        }
      : {}),
  });
  ctx.sandbox = helperFrame(o.home);
  try {
    return await domToCanvas(ctx);
  } finally {
    destroyContext(ctx);
  }
}

/** Draws the grey "not drawn" box over a part, on a canvas at `scale`. */
export function drawNotDrawn(g: CanvasRenderingContext2D, r: Rect, scale: number): void {
  const x = r.left * scale;
  const y = r.top * scale;
  const w = r.width * scale;
  const hh = r.height * scale;
  g.save();
  g.beginPath();
  g.rect(x, y, w, hh);
  g.clip();
  g.fillStyle = "#d8d8d8";
  g.fillRect(x, y, w, hh);
  g.strokeStyle = "#c2c2c2";
  g.lineWidth = 2 * scale;
  const step = 12 * scale;
  for (let d = -hh; d < w; d += step) {
    g.beginPath();
    g.moveTo(x + d, y + hh);
    g.lineTo(x + d + hh, y);
    g.stroke();
  }
  g.strokeStyle = "#8a8a8a";
  g.lineWidth = scale;
  g.strokeRect(x + scale / 2, y + scale / 2, w - scale, hh - scale);
  if (w > 60 * scale && hh > 18 * scale) {
    g.font = `600 ${12 * scale}px system-ui, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    const tw = g.measureText("not drawn").width + 10 * scale;
    g.fillStyle = "#f4f4f4";
    g.fillRect(x + (w - tw) / 2, y + hh / 2 - 9 * scale, tw, 18 * scale);
    g.fillStyle = "#444444";
    g.fillText("not drawn", x + w / 2, y + hh / 2);
  }
  g.restore();
}

/** Outlines a selected element in orange on the window's picture, with its number. */
export function drawOutline(g: CanvasRenderingContext2D, r: Rect, scale: number, no: number): void {
  const x = r.left * scale;
  const y = r.top * scale;
  const w = r.width * scale;
  const hh = r.height * scale;
  const line = Math.max(2, 2.5 * scale);
  g.save();
  g.strokeStyle = OUTLINE;
  g.lineWidth = line;
  g.strokeRect(x - line / 2, y - line / 2, w + line, hh + line);
  const label = String(no);
  g.font = `700 ${12 * scale}px system-ui, sans-serif`;
  const tw = Math.max(16 * scale, g.measureText(label).width + 8 * scale);
  const th = 16 * scale;
  // The number sits above the outline, or inside it at the top when there is no room.
  const ty = y - line - th >= 0 ? y - line - th : y;
  g.fillStyle = OUTLINE;
  g.fillRect(x - line, ty, tw, th);
  g.fillStyle = "#ffffff";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(label, x - line + tw / 2, ty + th / 2);
  g.restore();
}

/** A canvas of a part of another canvas, scaled to fit `maxW` × MAX_H. */
function cut(src: HTMLCanvasElement, sx: number, sy: number, sw: number, sh: number, maxW: number): HTMLCanvasElement {
  const k = Math.min(1, maxW / sw, MAX_H / sh);
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(sw * k));
  c.height = Math.max(1, Math.round(sh * k));
  const g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c;
}

const jpeg = (c: HTMLCanvasElement): LookImage => ({
  data: c.toDataURL("image/jpeg", LOOK_QUALITY),
  w: c.width,
  h: c.height,
});

/** Where the look draws: Onsite's host, which it leaves out, and the shadow root that holds the helper frame. */
export interface LookEnv {
  host: Element | null;
  home: ShadowRoot | Element;
}

/**
 * Takes a look: the window and a close-up of each element of `stamps` that
 * the page has now. It reads the page and draws on canvases of its own.
 */
export async function takeLook(env: LookEnv, stamps: readonly string[]): Promise<Omit<LookRequest, "id">> {
  const v = windowSize();
  const scroll = { x: scrollX, y: scrollY };
  const background = pageBackground();
  const parts = notDrawnParts(env.host, v);
  const els = lookElements(stamps, env.host).map((x) => ({ ...x, rect: toRect(x.el.getBoundingClientRect()) }));
  // One drawing of the window. With selected elements, at 2×, so a close-up of a visible element is a cut of it.
  const scale = els.length > 0 ? CLOSE_SCALE : Math.min(1, LOOK_MAX_W / v.w);
  const whole = await draw({
    node: document.documentElement,
    scale,
    width: v.w,
    height: v.h,
    scroll,
    host: env.host,
    home: env.home,
    background,
  });
  const k = whole.width / v.w;
  const g = whole.getContext("2d")!;
  for (const p of parts) drawNotDrawn(g, p.rect, k);

  const elements: Array<LookImage & { stamp: string }> = [];
  for (const e of els) {
    const pad = {
      left: e.rect.left - CLOSE_MARGIN,
      top: e.rect.top - CLOSE_MARGIN,
      width: e.rect.width + 2 * CLOSE_MARGIN,
      height: e.rect.height + 2 * CLOSE_MARGIN,
    };
    const seen = inWindow(pad, v);
    const shown = inWindow(e.rect, v);
    let close: HTMLCanvasElement;
    if (seen && shown && shown.width * shown.height >= 0.5 * e.rect.width * e.rect.height) {
      close = cut(whole, seen.left * k, seen.top * k, seen.width * k, seen.height * k, LOOK_MAX_W);
    } else {
      // Mostly out of the window: the element drawn on its own.
      try {
        const own = await draw({ node: e.el, scale: CLOSE_SCALE, host: env.host, home: env.home, background });
        close = cut(own, 0, 0, own.width, own.height, LOOK_MAX_W);
      } catch {
        continue;
      }
    }
    elements.push({ ...jpeg(close), stamp: e.stamp });
  }

  const pageW = Math.min(v.w, LOOK_MAX_W);
  const page = cut(whole, 0, 0, whole.width, whole.height, pageW);
  const pk = page.width / v.w;
  const pg = page.getContext("2d")!;
  for (const e of els) if (inWindow(e.rect, v)) drawOutline(pg, e.rect, pk, e.no);
  const out: Omit<LookRequest, "id"> = { page: jpeg(page), elements, viewport: v };
  if (parts.length > 0) out.notDrawn = parts.map((p) => p.kind);
  return out;
}
