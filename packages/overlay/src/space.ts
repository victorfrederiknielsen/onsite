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
// take `position: fixed`. So does a part that the viewport's edge holds,
// such as a bar beside a tall element (T-040): a scroll moves its element,
// not the part. An element in a scroll area of its own moves when that area
// scrolls; its drawings follow from the scroll listener, a frame late, as
// before.
//
// A clip box takes no size while nothing in its space shows (T-040). So the
// page keeps its own height when the person does not use Onsite, also when
// it gets shorter with no change to the DOM.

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
  /** The one sticky container that sticks in the viewport, when the element is in exactly one: its drawings go in a lane (T-040). */
  sticky?: Element;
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
  const fixed = sticky.some((s) => stuck(s, read));
  return sticky.length === 1 ? { clip, fixed, sticky: sticky[0]! } : { clip, fixed };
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

/**
 * True when the viewport's edge holds a part (T-040): a window scroll of
 * one pixel moves its element but not the part. `top` is where the part
 * sits, in viewport pixels. `at(dy)` is where it would sit if the page
 * were `dy` pixels lower: it runs the part's placement again with every box
 * that scrolls moved by `dy`. One way is enough: at the top of the page,
 * only a scroll down can come, and at the end only a scroll up. A held part
 * takes `position: fixed`, so the scroll leaves it at the edge in the same
 * frame. The next placement gives it its page place again when it is
 * beside its element, at the same pixels, so the switch does not show.
 */
export function held(top: number, at: (dy: number) => number): boolean {
  return Math.abs(at(-1) - top) < 0.5 || Math.abs(at(1) - top) < 0.5;
}

/** A box `dy` pixels lower. */
export function lower<T extends { top: number }>(b: T, dy: number): T {
  return dy === 0 ? b : { ...b, top: b.top + dy };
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
 * True when something in a space shows: a drawing that is not hidden. A
 * drawing hides with the `hidden` attribute or with `visibility: hidden`
 * on its own style. A lane counts when a drawing in it shows.
 */
export function inUse(s: Space): boolean {
  return showing(s.origin);
}

function showing(origin: Element): boolean {
  for (const el of origin.children) {
    if (!(el instanceof HTMLElement) || el.hidden || el.style.visibility === "hidden") continue;
    const inner = el.hasAttribute("data-lane") ? el.querySelector("[data-origin]") : null;
    if (!inner || showing(inner)) return true;
  }
  return false;
}

/**
 * A lane (T-040, B2-4): the drawings of the elements in one sticky
 * container. The browser decides on its compositor, in each frame, whether
 * a sticky box sticks. A choice that a placement makes is one frame late
 * where the container starts or stops sticking. So the lane copies the
 * container: its box has the place and size of the container's containing
 * block, and in it, a sticky box of the overlay's own has the container's
 * size, its sticky offsets and its normal place. The browser then sticks
 * both in the same frame. The drawings go in the lane's origin box, in
 * viewport pixels, as in a page space.
 */
export interface Lane {
  /** The box at the place of the container's containing block. */
  box: HTMLElement;
  /** The space above the sticky box: from the block's top to the container's margin box. */
  gap: HTMLElement;
  /** The overlay's sticky box, a copy of the container's. */
  stick: HTMLElement;
  /** The drawings go here, in viewport pixels. */
  origin: HTMLElement;
  /** The container's normal place: its top, in pixels below its block's top, from when it was last seen not stuck. */
  normal: number | null;
}

/** Makes a lane. Its origin box carries the class `page`, so the page layer's rules reach its drawings. */
export function makeLane(): Lane {
  const origin = document.createElement("div");
  origin.className = "page";
  origin.setAttribute("data-origin", "");
  const stick = document.createElement("div");
  stick.className = "stick";
  stick.append(origin);
  const gap = document.createElement("div");
  const box = document.createElement("div");
  box.className = "lane";
  box.setAttribute("data-lane", "");
  box.append(gap, stick);
  return { box, gap, stick, origin, normal: null };
}

/**
 * Fits a lane to its sticky container. Call it after the page space that
 * holds the lane is on the viewport (fit): the lane's box takes viewport
 * pixels there. The container's normal place is known only while it does
 * not stick. Before it was ever seen so, the lane takes it as the first
 * thing in its block, as a sidebar or a stepper is. Whatever the lane's
 * sticky box does, its origin box is put on the viewport, so the drawings
 * are in place after each placement; only the motion between placements
 * can differ when the normal place is wrong.
 */
export function fitLane(l: Lane, el: Element) {
  const block = parentBox(el);
  if (!block) return;
  const px = (v: string) => Number.parseFloat(v) || 0;
  const s = getComputedStyle(el);
  const bs = getComputedStyle(block);
  const r = el.getBoundingClientRect();
  const b = block.getBoundingClientRect();
  // The block's content box, in viewport pixels.
  const left = b.left + block.clientLeft + px(bs.paddingLeft);
  const top = b.top + block.clientTop + px(bs.paddingTop);
  const width = Math.max(0, block.clientWidth - px(bs.paddingLeft) - px(bs.paddingRight));
  const height = Math.max(0, block.clientHeight - px(bs.paddingTop) - px(bs.paddingBottom));
  const mt = px(s.marginTop);
  const mb = px(s.marginBottom);
  const t = Number.parseFloat(s.top);
  const bo = Number.parseFloat(s.bottom);
  const vh = document.documentElement.clientHeight || innerHeight;
  const atTop = Number.isFinite(t) && Math.abs(r.top - t) < 0.5;
  const atBottom = Number.isFinite(bo) && Math.abs(r.bottom - (vh - bo)) < 0.5;
  // The end of its block can push a stuck container: then its place says nothing of its normal place either.
  const atEnds = Math.abs(r.bottom + mb - (top + height)) < 0.5 || Math.abs(r.top - mt - top) < 0.5;
  if (!atTop && !atBottom && !atEnds) l.normal = r.top - top;
  let normal = l.normal ?? mt;
  // Stuck at the top, its normal place is at or above where it is; stuck at the bottom, at or below.
  if ((atTop && top + normal > r.top + 0.5) || (atBottom && top + normal < r.top - 0.5)) normal = r.top - top;
  Object.assign(l.box.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
  l.gap.style.height = `${Math.max(0, normal - mt)}px`;
  Object.assign(l.stick.style, {
    top: Number.isFinite(t) ? `${t}px` : "auto",
    bottom: Number.isFinite(bo) ? `${bo}px` : "auto",
    marginTop: `${mt}px`,
    marginBottom: `${mb}px`,
    marginLeft: `${r.left - left}px`,
    width: `${r.width}px`,
    height: `${r.height}px`,
  });
  const at = l.stick.getBoundingClientRect();
  l.origin.style.left = `${-at.left}px`;
  l.origin.style.top = `${-at.top}px`;
}

/**
 * Gives a space's clip box the document's size and puts its origin box on
 * the viewport. With `fixed`, the origin box is fixed to the viewport, for
 * drawings of an element that stays put while the window scrolls. A space
 * where nothing shows keeps a clip box of 0 × 0 (T-040): it then holds no
 * size until the next placement, whatever the page does.
 */
export function fit(s: Space, f: PageFrame, fixed = false) {
  const any = inUse(s);
  s.clip.style.width = `${any ? f.w : 0}px`;
  s.clip.style.height = `${any ? f.h : 0}px`;
  const o = s.origin.style;
  o.position = fixed ? "fixed" : "";
  o.left = `${fixed ? 0 : f.x}px`;
  o.top = `${fixed ? 0 : f.y}px`;
  o.width = `${f.vw}px`;
  o.height = `${f.vh}px`;
}
