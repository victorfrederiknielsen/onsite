// Page space (T-034, ADR 0014). Chrome scrolls the page on its compositor
// thread and paints that frame before any script runs. A drawing that a
// scroll listener moves is one painted frame late. A drawing in page space
// is not: it sits in the document's scrolling content, so the window scroll
// moves it with the page, in the same frame.
//
// A page space is two boxes of the overlay's own. The clip box sits at the
// document's top-left corner and has the document's size: it scrolls with
// the page, and it cuts off what would make the document larger. In it, the
// origin box has the viewport's size and sits at the viewport's place in the
// document. The drawings go in the origin box and keep viewport pixels, so
// the origin box is the one place that converts between the two.
//
// Two kinds of element do not move with the window scroll: one in a fixed
// container, and one in a sticky container that is stuck. Their drawings
// take `position: fixed`. An element in a scroll area of its own moves when
// that area scrolls; its drawings follow from the scroll listener, a frame
// late, as before.

/** An area of the viewport, in viewport pixels. An open side is ±Infinity. */
export interface Edges {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** How an element sits for the window scroll. */
export interface Seat {
  /** The inside of the element's scroll areas, where it can show. Null when only the viewport cuts it. */
  clip: Edges | null;
  /** The element stays where it is in the viewport while the window scrolls. */
  fixed: boolean;
}

/** What seat() reads from the page. */
export interface SeatRead {
  style(el: Element): Pick<CSSStyleDeclaration, "position" | "overflowX" | "overflowY" | "top" | "bottom">;
  /** The element's border box. */
  rect(el: Element): Edges;
  /** The element's inside: its border box without its borders and scroll bars. */
  inner(el: Element): Edges;
  /** The viewport's height without scroll bars. */
  height(): number;
}

/** The parent box of an element: its slot, its parent, or the host of its shadow root. */
export function parentBox(el: Element): Element | null {
  if (el.assignedSlot) return el.assignedSlot;
  if (el.parentElement) return el.parentElement;
  const root = el.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

/** An overflow that cuts off the content. */
const cuts = (v: string) => v !== "" && v !== "visible";
/** An overflow that makes a scroll area. `clip` cuts off the content but does not scroll. */
const scrolls = (v: string) => v === "auto" || v === "scroll" || v === "hidden";

/**
 * How an element sits for the window scroll: the inside of the scroll areas
 * that cut it off, and whether it stays put while the window scrolls. It
 * walks up the element's parents. A box with `position: absolute` is not
 * cut off by the parents between it and its containing block. The body's
 * overflow belongs to the viewport while the root's overflow is visible.
 */
export function seat(el: Element, read: SeatRead): Seat {
  const html = el.ownerDocument.documentElement;
  const body = el.ownerDocument.body;
  const own = read.style(el);
  if (own.position === "fixed") return { clip: null, fixed: true };
  const root = read.style(html);
  const bodyOwns = cuts(root.overflowX) || cuts(root.overflowY);
  let clip: Edges | null = null;
  // An absolutely positioned box escapes the overflow of each parent up to its containing block.
  let escapes = own.position === "absolute";
  // The sticky boxes whose scroll area is the viewport.
  let sticky: Element[] = own.position === "sticky" ? [el] : [];
  for (let a = parentBox(el); a && a !== html; a = parentBox(a)) {
    const s = read.style(a);
    const owns = a !== body || bodyOwns;
    // A sticky box below a scroll area sticks in that area, not in the viewport.
    if (owns && (scrolls(s.overflowX) || scrolls(s.overflowY))) sticky = [];
    if (s.position === "sticky") sticky.push(a);
    if (escapes && s.position === "static") continue;
    escapes = s.position === "absolute";
    const x = owns && cuts(s.overflowX);
    const y = owns && cuts(s.overflowY);
    if (x || y) clip = cut(clip, read.inner(a), x, y);
    if (s.position === "fixed") return { clip, fixed: true };
  }
  return { clip, fixed: sticky.some((s) => stuck(s, read)) };
}

/** Narrows an area to the inside of a box, on the axes given. */
function cut(clip: Edges | null, inner: Edges, x: boolean, y: boolean): Edges {
  const c = clip ?? { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };
  return {
    left: x ? Math.max(c.left, inner.left) : c.left,
    right: x ? Math.min(c.right, inner.right) : c.right,
    top: y ? Math.max(c.top, inner.top) : c.top,
    bottom: y ? Math.min(c.bottom, inner.bottom) : c.bottom,
  };
}

/**
 * True when a sticky box is stuck to the viewport's top or bottom edge: then
 * a scroll in that direction leaves it where it is. A box at its own place
 * that is also at the edge counts as stuck: a scroll toward the edge keeps it there.
 */
function stuck(el: Element, read: SeatRead): boolean {
  const s = read.style(el);
  const r = read.rect(el);
  const top = Number.parseFloat(s.top);
  const bottom = Number.parseFloat(s.bottom);
  return (
    (Number.isFinite(top) && Math.abs(r.top - top) < 1) ||
    (Number.isFinite(bottom) && Math.abs(r.bottom - (read.height() - bottom)) < 1)
  );
}

/** The part of a box inside an area, or null when none of it is. */
export function within(
  b: { left: number; top: number; width: number; height: number },
  c: Edges,
): { left: number; top: number; width: number; height: number } | null {
  const left = Math.max(b.left, c.left);
  const top = Math.max(b.top, c.top);
  const right = Math.min(b.left + b.width, c.right);
  const bottom = Math.min(b.top + b.height, c.bottom);
  return right > left && bottom > top ? { left, top, width: right - left, height: bottom - top } : null;
}

/** Reads the page for seat(), once for each element in one pass. */
export function pageRead(): SeatRead {
  const styles = new Map<Element, CSSStyleDeclaration>();
  const rects = new Map<Element, Edges>();
  const inners = new Map<Element, Edges>();
  let h = -1;
  return {
    style(el) {
      let s = styles.get(el);
      if (!s) {
        s = getComputedStyle(el);
        styles.set(el, s);
      }
      return s;
    },
    rect(el) {
      let r = rects.get(el);
      if (!r) {
        const b = el.getBoundingClientRect();
        r = { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
        rects.set(el, r);
      }
      return r;
    },
    inner(el) {
      let r = inners.get(el);
      if (!r) {
        const b = this.rect(el);
        const left = b.left + el.clientLeft;
        const top = b.top + el.clientTop;
        r = { left, top, right: left + el.clientWidth, bottom: top + el.clientHeight };
        inners.set(el, r);
      }
      return r;
    },
    height() {
      if (h < 0) h = document.documentElement.clientHeight || innerHeight;
      return h;
    },
  };
}

/** A page space: its clip box and its origin box, and the element its drawings follow, when it has one. */
export interface Space {
  clip: HTMLElement;
  origin: HTMLElement;
  anchor?: () => Element | undefined;
}

/** Makes a page space around an origin box of the overlay's own. */
export function makeSpace(origin: HTMLElement, anchor?: () => Element | undefined): Space {
  origin.setAttribute("data-origin", "");
  const clip = document.createElement("div");
  clip.className = "pagespace";
  clip.append(origin);
  return { clip, origin, anchor };
}

/**
 * Takes the clip boxes' size away, so the document's size can be read
 * without them. Otherwise a clip box would keep the document as large as it
 * was. Call it before any read of the layout in a pass.
 */
export function shrink(spaces: readonly Space[]) {
  for (const s of spaces) {
    s.clip.style.width = "0px";
    s.clip.style.height = "0px";
  }
}

/** The document's size and the viewport's place in it, read after shrink(). */
export interface PageFrame {
  w: number;
  h: number;
  /** The viewport's top-left corner, in the host's pixels. */
  x: number;
  y: number;
  /** The viewport's size without scroll bars. */
  vw: number;
  vh: number;
}

/** Reads the document's size and the viewport's place in it. The host is the overlay's element, at the document's corner. */
export function pageFrame(host: Element): PageFrame {
  const doc = document.scrollingElement ?? document.documentElement;
  const at = host.getBoundingClientRect();
  const d = document.documentElement;
  return {
    w: doc.scrollWidth,
    h: doc.scrollHeight,
    x: -at.left,
    y: -at.top,
    vw: d.clientWidth || innerWidth,
    vh: d.clientHeight || innerHeight,
  };
}

/**
 * Gives a space's clip box the document's size and puts its origin box on
 * the viewport. With `fixed`, the origin box is fixed to the viewport, for
 * drawings of an element that stays put while the window scrolls.
 */
export function fit(s: Space, f: PageFrame, fixed = false) {
  s.clip.style.width = `${f.w}px`;
  s.clip.style.height = `${f.h}px`;
  const o = s.origin.style;
  o.position = fixed ? "fixed" : "";
  o.left = `${fixed ? 0 : f.x}px`;
  o.top = `${fixed ? 0 : f.y}px`;
  o.width = `${f.vw}px`;
  o.height = `${f.vh}px`;
}
