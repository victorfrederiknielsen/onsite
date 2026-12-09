// The page layer: everything the overlay draws over the app. It is a layer
// in the shadow root, above the page, in page space (space.ts): the window
// scroll moves it with the page. It holds the hover box, the selected
// elements, the comment pins, the flash of a write, the take switch, the
// frames of runs (frames.ts) and the hold-Alt view. It reads the app's element boxes and never sets a
// style, a class or an attribute on the app's elements. Its colours follow
// the page's scheme, not the panel's.

import type { AltMarks, CommentView, Marks, RunId, Scheme, TakeId, TakeView } from "@onsite/core";
import { COMP_ATTR, SRC_ATTR } from "@onsite/core";
import { cornerDashes, onCorners } from "./corners.ts";
import type { Box } from "./dock.ts";
import { h, patch, place, reducedMotion, svg } from "./dom.ts";
import {
  addMarks,
  askMarks,
  clearOf,
  FRAME_PAD,
  type FrameAsk,
  type FramePrefs,
  inBoxes,
  type LabelAsk,
  labelShows,
  labelSpot,
  labelSpots,
  shownTag,
} from "./frames.ts";
import type { QuickRoom } from "./quick.ts";
import {
  fit,
  fitLane,
  held,
  inUse,
  type Lane,
  lower,
  makeLane,
  makeSpace,
  pageFrame,
  pageRead,
  type Seat,
  type Space,
  seat,
  shrink,
  within,
} from "./space.ts";
import { MOTION } from "./styles.ts";
import { baseName, fileOf, stampChip, stampWhere, takeName, takeRef } from "./words.ts";

/**
 * The most elements one stamp or selector marks. A frame on a list stamp
 * outlines every item of a list up to this long: each
 * placement reads each outlined element's box, about 2 ms for 200.
 */
export const MAX_PER_MARK = 200;

/** The page's elements of a mark, without the overlay's host, `html` and `body`. */
export function findMarked(marks: Partial<Marks>, host: Element | null, max = MAX_PER_MARK): Element[] {
  const out = new Set<Element>();
  const add = (list: Iterable<Element>) => {
    let n = 0;
    for (const el of list) {
      if (n >= max) return;
      if (el === document.documentElement || el === document.body || el === host || host?.contains(el)) continue;
      out.add(el);
      n++;
    }
  };
  for (const st of marks.stamps ?? []) add(document.querySelectorAll(`[${SRC_ATTR}="${CSS.escape(st)}"]`));
  for (const sel of marks.selectors ?? []) {
    try {
      add(document.querySelectorAll(sel));
    } catch {
      // A selector this browser does not take: it marks nothing.
    }
  }
  return [...out];
}

/**
 * The element that a frame outlines for an ask with no selection: the
 * smallest one that holds every element the ask's takes change. So the frame
 * stays the same for every take and version of the ask, and holds the whole
 * change. When the changes share no element below `body`, as an app root and
 * a portal do, it holds the part with the most changed elements.
 */
export function changeFrame(els: Element[]): Element | null {
  const top = (el: Element) => {
    let x = el;
    while (x.parentElement && x.parentElement !== document.body && x.parentElement !== document.documentElement)
      x = x.parentElement;
    return x;
  };
  const parts = new Map<Element, Element[]>();
  for (const el of els) {
    const t = top(el);
    parts.set(t, [...(parts.get(t) ?? []), el]);
  }
  let most: Element[] = [];
  for (const p of parts.values()) if (p.length > most.length) most = p;
  let frame: Element | null = most[0] ?? null;
  for (const el of most.slice(1)) {
    while (frame && !frame.contains(el)) frame = frame.parentElement;
  }
  return frame;
}

/** The nearest stamped element at or above a node. */
export function stamped(node: EventTarget | null): Element | null {
  return node instanceof Element ? node.closest(`[${SRC_ATTR}]`) : null;
}

/** The least space between a box's label and the viewport's edge. */
export const TAG_EDGE = 4;

/**
 * Where a label sits for an outlined element, so it stays inside the
 * viewport: above the outline when there is room, else below it, else just
 * inside its top edge. Its left edge lines up with the outline's, and moves
 * in from the viewport's left or right edge. `box` is the outline in
 * viewport pixels; the answer is relative to the outline's top-left corner.
 */
export function tagSpot(
  box: { left: number; top: number; width: number; height: number },
  tag: { w: number; h: number },
  v: { w: number; h: number },
  gap: number,
): { left: number; top: number } {
  const e = TAG_EDGE;
  const left = Math.max(e, Math.min(box.left, v.w - tag.w - e));
  const above = box.top - gap - tag.h;
  const below = box.top + box.height + gap;
  const top =
    above >= e ? above : below + tag.h <= v.h - e ? below : Math.max(e, Math.min(box.top + gap, v.h - tag.h - e));
  return { left: left - box.left, top: top - box.top };
}

/**
 * Moves the label of a hover or flash box (.tag, .updated) by tagSpot, after
 * the box was placed. A label that the viewport's edge holds, as inside the
 * top of an element taller than the viewport, is fixed at its viewport
 * pixels. `scrolls` is false when the box itself stays put.
 */
function fitTag(d: { box: HTMLElement }, r: DOMRect, pad: number, scrolls: boolean) {
  const tag = d.box.querySelector<HTMLElement>(":scope > .tag, :scope > .updated");
  if (!tag) return;
  const gap = tag.classList.contains("updated") ? 4 : 6;
  const box = { left: r.left - pad, top: r.top - pad, width: r.width + pad * 2, height: r.height + pad * 2 };
  const size = { w: tag.offsetWidth, h: tag.offsetHeight };
  const v = { w: innerWidth, h: innerHeight };
  const at = tagSpot(box, size, v, gap);
  const fixed = scrolls && held(box.top + at.top, (dy) => box.top + dy + tagSpot(lower(box, dy), size, v, gap).top);
  tag.style.position = fixed ? "fixed" : "";
  tag.style.left = `${fixed ? box.left + at.left : at.left}px`;
  tag.style.top = `${fixed ? box.top + at.top : at.top}px`;
  tag.style.bottom = "auto";
}

/** The nearest stamped element above an element. At the top of a shadow root, it goes on from the root's host. */
export function stampedAbove(el: Element): Element | null {
  const root = el.getRootNode();
  return stamped(el.parentElement ?? (root instanceof ShadowRoot ? root.host : null));
}

/** The first stamped element inside an element, in page order. */
export function stampedBelow(el: Element): Element | null {
  return el.querySelector(`[${SRC_ATTR}]`);
}

const shows = (r: DOMRect) =>
  r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;

/** True when an element has a box: the page lays it out, on screen or off it. */
const hasBox = (r: DOMRect) => r.width > 0 || r.height > 0;

/**
 * True when at least half of a box is inside the viewport. A label
 * whose element went off screen stays while this holds, so it scrolls
 * away with the page in place of vanishing at once.
 */
export function mostlyOnScreen(b: Box, v: { w: number; h: number }): boolean {
  if (b.width <= 0 || b.height <= 0) return false;
  const w = Math.max(0, Math.min(b.left + b.width, v.w) - Math.max(b.left, 0));
  const h = Math.max(0, Math.min(b.top + b.height, v.h) - Math.max(b.top, 0));
  return w * h >= (b.width * b.height) / 2;
}

/**
 * Where a selected element sits in its list: the page's elements with its
 * stamp, in page order. The words of the items around it tell the
 * same list from another list with the same stamp, such as after a filter.
 */
export interface ListSpot {
  stamp: string;
  /** Its place among the elements with its stamp: 0 for the first. */
  place: number;
  /** How many elements have the stamp. */
  count: number;
  /** The words of the item before it, of its own item and of the item after it: "" past an end of the list. A list of one keeps its own words too. */
  words: [string, string, string];
  /** How many parents up from the element its item's box is. A list of one has no neighbours to tell: it uses the depth of a longer list. */
  depth: number;
}

/** The most characters of an item's words that a selection keeps. */
const WORDS_MAX = 120;

/** The page's elements with a stamp, in page order, without the overlay's own. No cap: a selection can sit far down a long list. */
function stampList(stamp: string, host: Element | null): Element[] {
  return sameStamp(stamp).filter(
    (el) => el !== document.documentElement && el !== document.body && el !== host && !host?.contains(el),
  );
}

/**
 * The words of the item at `i` in a list: the text of the largest box
 * around the element that holds no other element of the list, such as its
 * table row. So a badge's item names the row's customer, not only "Paid".
 * A box that holds another element of the list holds a neighbour too: the
 * list is in page order. An element with no neighbour, in a list of one,
 * would climb to the whole page: its box is `depth` parents up.
 */
function itemBox(list: Element[], i: number, depth = 0): { words: string; depth: number } {
  const el = list[i];
  if (!el) return { words: "", depth: 0 };
  const others = [list[i - 1], list[i + 1]].filter((x): x is Element => x !== undefined);
  let box: Element = el;
  let up = 0;
  for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const around = p;
    if (others.length === 0 ? up >= depth : others.some((o) => around.contains(o))) break;
    box = around;
    up++;
  }
  const words = (box.textContent ?? "")
    .slice(0, WORDS_MAX * 4)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, WORDS_MAX);
  return { words, depth: up };
}

/** The words of the item at `i` in a list (itemBox). */
const itemWords = (list: Element[], i: number, depth = 0) => itemBox(list, i, depth).words;

/**
 * Where an element sits in its list now. Null for an element with
 * no stamp or off the page. In a list of one, its item's box is `depth`
 * parents up: the depth that a longer list showed.
 */
export function listSpot(el: Element, host: Element | null, depth = 0): ListSpot | null {
  const stamp = el.getAttribute(SRC_ATTR);
  if (!stamp || !el.isConnected) return null;
  const list = stampList(stamp, host);
  const place = list.indexOf(el);
  if (place < 0) return null;
  // A list of one keeps its own words too: a list that a filter made that short is found again only by them.
  const own = itemBox(list, place, depth);
  const words: ListSpot["words"] = [itemWords(list, place - 1), own.words, itemWords(list, place + 1)];
  return { stamp, place, count: list.length, words, depth: own.depth };
}

/** The most spots that a selection keeps: one for each length of its list. */
export const SPOTS_MAX = 8;

/**
 * A selection's spots with the spot that its element has now. A
 * selection keeps one spot for each length of its list, newest first: the
 * spot for this length takes the place of the older one, and the spots for
 * other lengths stay. So a filter that narrows the list keeps the spot in
 * the full list, and the selection is found there when the filter clears.
 * A new stamp starts over: the source line moved.
 */
export function keepSpot(spots: readonly ListSpot[], now: ListSpot): ListSpot[] {
  const same = spots.filter((s) => s.stamp === now.stamp && s.count !== now.count);
  return [now, ...same].slice(0, SPOTS_MAX);
}

/** Words with each run of digits as one sign, so a clock or a price that ticks keeps its item. */
const bare = (words: string) => words.replace(/\d+/g, "0");

/**
 * True when a selected element that stayed on the page shows another item
 * now: its own words and the words of the items on both sides all
 * changed since `was`, its spot at the last placement, and it is at the
 * same place. React does that to a list keyed by index after a page change
 * or a sort: it keeps each element at its place and changes its words. An
 * element that moved to another place was moved by a list keyed by its
 * item: it is the same item. A side with no item at `was`, an end of the
 * list, tells nothing and counts as changed. Digits do not count. Words of
 * item boxes at other depths tell nothing either. Only an element of a
 * list can become another item: call it only for one.
 */
export function otherItem(was: ListSpot, now: ListSpot): boolean {
  const changed = (a: string, b: string) => a === "" || bare(a) !== bare(b);
  return (
    was.place === now.place &&
    was.depth === now.depth &&
    bare(was.words[1]) !== bare(now.words[1]) &&
    changed(was.words[0], now.words[0]) &&
    changed(was.words[2], now.words[2])
  );
}

/**
 * The element in the place of a selected one that left the page. React puts such an element in place of the old one after
 * a write, a route change or a filter. It is the element at the same place
 * among the elements with the stamp, and only in the same list: the spot
 * for the list's length now, and the same words in its own item, or in the
 * items on both sides of it (a write may change its own words). A list of
 * one has no items beside it: only its own words count there. The one
 * element of a stamp that never had more is found on its own, whatever its
 * words (D7). Null when the list is another one, or when `taken` holds
 * that element: another selection has it already.
 */
export function foundAgain(
  spots: ListSpot | readonly ListSpot[],
  host: Element | null,
  taken: ReadonlySet<Element> = new Set(),
): Element | null {
  const all: readonly ListSpot[] = Array.isArray(spots) ? spots : [spots as ListSpot];
  if (all.length === 0) return null;
  const list = stampList(all[0]!.stamp, host);
  const spot = all.find((s) => s.count === list.length);
  if (!spot) return null;
  const el = list[spot.place];
  if (!el || taken.has(el)) return null;
  if (list.length === 1 && all.every((s) => s.count === 1)) return el;
  const [before, own, after] = spot.words;
  if (itemWords(list, spot.place, spot.depth) === own) return el;
  if (before === "" && after === "") return null;
  return itemWords(list, spot.place - 1) === before && itemWords(list, spot.place + 1) === after ? el : null;
}

/**
 * In the viewport or less than one viewport away from it. A box there is
 * placed: the window scroll can bring it in before the layer places it again.
 */
const near = (r: DOMRect) =>
  r.width > 0 &&
  r.height > 0 &&
  r.bottom > -innerHeight &&
  r.right > -innerWidth &&
  r.top < 2 * innerHeight &&
  r.left < 2 * innerWidth;

/** How long after the last scroll event the page counts as at rest, in ms. */
const SCROLL_REST = 150;

/** What the layer draws, read from the overlay each time it draws. */
export interface LayerState {
  pageScheme: Scheme;
  hover: Element | null;
  /** The selected elements, each with the number of its selection: the key of its outline. */
  pins: ReadonlyArray<{ el: Element; id: number }>;
  comments: CommentView[];
  /** The comments chosen for the next ask. */
  chosen: string[];
  /** The comment whose card is open, or "". */
  openComment: string;
  takes: TakeView[];
  /** The takes that the page shows, one per ask at most. */
  showing: TakeId[];
  /** The hold-Alt view: on, and why. */
  alt: "off" | "held" | "pinned";
  altMarks: AltMarks | null;
  /** The group of takes whose version menu is open: its takes joined with spaces, or "". */
  altMenu: string;
  /** The panel's box at the place where it ends up, which a comment's card keeps clear of, or null when it is closed. */
  avoid: Box | null;
  /** The asks that show a frame, oldest first. */
  frames: FrameAsk[];
  /** The ask that the person selected: the panel's chat is its chat. "" when none is. */
  selected: RunId | "";
  /** The panel is open on the chat: the selected ask's label says that its chat shows. */
  chatOpen: boolean;
  /** The asks with news that the person has not seen: their labels show a dot. */
  news: ReadonlySet<RunId>;
  /** The title of the ask of a run, to name a take in a list that holds more than one ask. */
  titleOf(run: RunId): string;
  /** What the open takes change, for the frames: `GET marks`. */
  frameMarks: AltMarks | null;
  /** What the writes of each run flashed, as they landed. */
  liveMarks: ReadonlyMap<RunId, Marks>;
  /** The overlay waits for the server. */
  busy: boolean;
  /** The frame settings: how the corners move, the outline and when the labels show. */
  framePrefs: FramePrefs;
}

/** What the layer asks the overlay to do. */
export interface LayerActions {
  /** Shows a take for its ask: the hold-Alt version menu. */
  show(take: TakeId): void;
  /** Selects an ask and opens its chat, as a click on its label or its frame does. */
  selectAsk(ask: RunId): void;
  /** Shows the original for every ask that shows one of these takes. */
  hideTakes(takes: TakeId[]): void;
  toggleAltMenu(key: string): void;
  openComment(id: string): void;
  resolve(id: string): void;
  chooseComment(id: string): void;
  altKeyName(): string;
  /** The layer moved its drawings onto their elements: on a draw, a scroll or a change of the page. */
  positioned?(): void;
}

/** An ask's frame as drawn: its elements, the main element, and its label. */
interface DrawnFrame {
  /** The ask's id. */
  run: RunId;
  els: Element[];
  /** The element that carries the label; null while the frame's elements are gone. */
  main: Element | null;
  ctl: HTMLElement;
  /** The ask is the selected one. */
  open: boolean;
  /** The ask's chat is open: with Frame labels On hover, its label shows. */
  chat: boolean;
  /** The outlines of the frame's elements and the label's box, in viewport pixels, as placed last: the pointer hovers them. */
  hits: Box[];
  /** What finds the frame's elements while none is on the page: the layer draws again when one is back. */
  again: Partial<Marks> | null;
  /** The stamps of the ask's selected elements, and how many elements had them at the draw. */
  selected: string[];
  count: number;
}

interface Drawn {
  el: Element;
  box: HTMLElement;
  pad: number;
  /** Placement relative to the element's box, for pins and labels. */
  at?: (r: DOMRect, box: HTMLElement) => { left: number; top: number } | null;
  /** What the drawing shows, such as "pin:3" or "frame:r1:0": the next draw keeps the drawing with the same key. */
  key?: string;
}

export class PageLayer {
  /** The layer's origin box: the drawings go in it, in viewport pixels (space.ts). */
  readonly root: HTMLElement;
  /** The clip box of the layer's page space: the overlay puts it in the shadow root. */
  readonly area: HTMLElement;
  /** The page spaces that each placement fits to the page: the layer's, and the quick chat's (overlay.ts). */
  private readonly spaces: Space[] = [];
  private scrollTimer = 0;
  private drawn: Drawn[] = [];
  private temp: Drawn[] = [];
  /**
   * The hover box lasts across draws, so it can glide from one element to
   * the next. It glides only while the hovered element changes, not when
   * the page scrolls.
   */
  private hoverBox: HTMLElement | null = null;
  private hoverEl: Element | null = null;
  private glideTimer = 0;
  private frameId = 0;
  private altGroups: Array<{ key: string; takes: TakeId[]; els: Element[]; label: HTMLElement }> = [];
  private menu: HTMLElement | null = null;
  private card: { el: Element; box: HTMLElement } | null = null;
  private frames: DrawnFrame[] = [];
  /**
   * The tag or bar of each run's frame. It stays on the page across draws,
   * and a draw swaps only its contents, so its fade-in plays once and a
   * state update never makes it flicker. It goes when its frame goes.
   */
  private readonly ctls = new Map<RunId, HTMLElement>();
  /** What the frames outlined at the last draw, to tell the overlay when that changes. */
  /** Each bar and tag that shows, as placed last, and whether it stays put while the window scrolls. */
  private barsPlaced: Array<{ box: Box; still: boolean }> = [];
  /** The elements each run's frame has outlined, so only new ones fade in. */
  private readonly seen = new Map<RunId, WeakSet<Element>>();
  /** A draw runs because the frames no longer matched the page: its own placing does not check again. */
  private redrawing = false;
  /**
   * Where each run's bar or tag showed last, and the address of the page
   * that its element belongs to. The open bar of a frame whose
   * elements are gone stays there while the page has that address.
   */
  private readonly lastAt = new Map<RunId, { left: number; top: number; url: string }>();
  /** The stamp of the part of the page around each run's main element when its bar showed last (setGround). */
  private readonly ground = new Map<RunId, string>();
  /**
   * The page's address when the layer first saw each element that carries
   * a bar. A route change sets the new address before the app
   * takes the old page away: an element keeps the address it came with.
   */
  private readonly born = new WeakMap<Element, string>();
  /** Places the drawings again when an element they outline changes size. */
  private readonly sizes: ResizeObserver | null =
    typeof ResizeObserver === "function" ? new ResizeObserver(() => this.schedule()) : null;
  private readonly sized = new Set<Element>();
  /**
   * Places the drawings again, in the same frame, when the page's root or
   * body changes size, such as a collapse by a CSS transition. So a
   * page space never holds the document at its old size while something
   * shows. With nothing shown, the spaces take no size and this does nothing.
   */
  private readonly pageSize: ResizeObserver | null =
    typeof ResizeObserver === "function"
      ? new ResizeObserver(() => {
          if (this.spaces.some(inUse)) this.position();
        })
      : null;
  private readonly pageSized = new WeakSet<Element>();
  /** The lane of each sticky container that holds a drawn element (space.ts). */
  private readonly lanes = new Map<Element, Lane>();
  /** Until when the layer places its drawings on every frame, while a CSS transition of the app runs. */
  private followUntil = 0;
  private followId = 0;
  /**
   * The drawings of the last draw, by key, while a draw runs. The draw
   * takes again each one that it still needs and removes the rest, so a
   * drawing's entrance plays only when it is new.
   */
  private pool = new Map<string, Drawn>();
  /**
   * The outlines of frames whose elements are gone for a moment, as when
   * React puts a new element in place of the frame's one. They stay on the
   * page, hidden, and the next draw takes them again, so they do not fade in.
   */
  private held = new Map<string, Drawn>();
  /** The frame settings of the last draw. */
  private prefs: FramePrefs = { motion: "icon", outline: "corners", labels: "hover" };
  /** The logo's bracket places (logo.ts), or null while they rest: the corners of a frame whose run works follow them. */
  private places: readonly number[] | null = null;
  /**
   * The frame boxes whose corners follow the logo's places. A frame joins
   * while its run works. When the run ends, it stays until the brackets
   * reach the corners, so it finishes its move as the logo does.
   */
  private readonly following = new Set<HTMLElement>();
  /** The size of each frame box as placed last, and the path that its corners have now. */
  private readonly frameSize = new WeakMap<HTMLElement, { w: number; h: number; d: string }>();
  /** The pointer, in viewport pixels, while it is on the page or on the layer; null elsewhere. */
  private pointer: { x: number; y: number } | null = null;

  constructor(
    private readonly host: Element,
    private readonly read: () => LayerState,
    /** What the layer asks the overlay to do. */
    readonly act: LayerActions,
  ) {
    this.root = h("div", { class: "page", "data-layer": "page", "aria-live": "off" });
    this.area = this.space(this.root);
  }

  /**
   * Puts one of the overlay's boxes in page space (space.ts) and returns the
   * clip box to put in the shadow root. What goes in the box keeps viewport
   * pixels. With an anchor, the whole box is fixed while the anchor's
   * element stays put as the window scrolls.
   */
  space(origin: HTMLElement, anchor?: () => Element | undefined): HTMLElement {
    const s = makeSpace(origin, anchor);
    this.spaces.push(s);
    return s.clip;
  }

  /**
   * Draws every lasting drawing from the overlay's state. A drawing that
   * the last draw made and this one needs again stays on the page and only
   * changes where it differs (dom.ts, morph), so it does not blink and its
   * entrance does not play again.
   */
  draw() {
    const s = this.read();
    this.root.dataset.scheme = s.pageScheme;
    // The CSS draws the outline that the setting names: the corners, the line or none.
    this.root.dataset.outline = s.framePrefs.outline;
    this.prefs = s.framePrefs;
    // A control of a frame's bar may have the focus: give it back after the draw.
    const active = this.root.isConnected ? (this.root.getRootNode() as ShadowRoot | Document).activeElement : null;
    const focusKey = active && this.root.contains(active) ? active.getAttribute("data-fkey") : null;
    this.pool = new Map(this.held);
    this.held = new Map();
    for (const d of this.drawn) {
      if (d.box === this.hoverBox || !d.key) continue;
      // Two drawings with one key: the older one goes, so no outline stays behind.
      const twin = this.pool.get(d.key);
      if (twin && twin.box !== d.box) twin.box.remove();
      this.pool.set(d.key, d);
    }
    const labels = new Map(this.altGroups.map((g) => [g.key, g.label]));
    const menu = this.menu;
    const card = this.card?.box ?? null;
    this.drawn = [];
    this.altGroups = [];
    this.frames = [];
    this.menu = null;
    this.card = null;

    // The Alt view shows what every take changed: it takes the place of the frames.
    if (s.alt === "off") this.drawFrames(s);
    else {
      // The labels stay, hidden, so they come back after the Alt view without their entrance.
      for (const el of this.ctls.values()) el.hidden = true;
      if (s.altMarks) this.drawAlt(s, labels, menu);
    }

    s.pins.forEach((p, i) => {
      const box = h("div", { class: "box pinned" }, h("span", { class: "pinno" }, String(i + 1)));
      // By selection, not by element: two selections never share one outline, and none is left behind.
      this.keep(`pin:${p.id}`, { el: p.el, box, pad: 4 });
    });
    if (s.hover && !s.pins.some((p) => p.el === s.hover)) {
      const src = s.hover.getAttribute(SRC_ATTR) ?? "";
      const comp = s.hover.getAttribute(COMP_ATTR);
      // The keys that move the hover: ↑ when a stamped element is around it, ↓ when one is inside it.
      const walk = [stampedAbove(s.hover) && "↑", stampedBelow(s.hover) && "↓"].filter((k): k is string => !!k);
      const tag = h(
        "span",
        { class: "tag" },
        `${comp ? `${comp} · ` : ""}${stampChip(src)}`,
        ...(walk.length
          ? [
              h(
                "span",
                { class: "walk", "data-walk": walk.join(""), "aria-hidden": "true" },
                ...walk.map((k) => h("kbd", null, k)),
              ),
            ]
          : []),
      );
      // The same box moves to the next element: it glides there and resizes, with its label.
      const moved = this.hoverBox !== null && this.hoverEl !== s.hover;
      const box = this.hoverBox ?? h("div", { class: "box hover" });
      box.replaceChildren(tag);
      // A box that is in the layer already stays where it is in it: moving it would drop the glide.
      if (!this.root.contains(box)) this.root.append(box);
      this.drawn.push({ el: s.hover, box, pad: 4 });
      if (moved && !reducedMotion()) {
        box.classList.add("glide");
        clearTimeout(this.glideTimer);
        this.glideTimer = window.setTimeout(() => box.classList.remove("glide"), MOTION.hover);
      }
      this.hoverBox = box;
      this.hoverEl = s.hover;
    } else {
      this.hoverBox?.remove();
      this.hoverBox = null;
      this.hoverEl = null;
    }
    this.drawCommentPins(s, card);
    // What the last draw drew and this one did not: it goes. (The draw methods set this.menu and this.card again.)
    for (const d of this.pool.values()) d.box.remove();
    this.pool.clear();
    for (const label of labels.values()) if (!this.altGroups.some((g) => g.label === label)) label.remove();
    const now = { menu: this.menu as HTMLElement | null, card: this.card as { box: HTMLElement } | null };
    if (menu && menu !== now.menu) menu.remove();
    if (card && card !== now.card?.box) card.remove();
    this.position();
    if (focusKey) {
      const el = [...this.root.querySelectorAll<HTMLElement>("[data-fkey]")].find(
        (x) => x.getAttribute("data-fkey") === focusKey,
      );
      el?.focus({ preventScroll: true });
    }
  }

  /**
   * Draws the frame of each ask: only the elements the person selected, so
   * the change inside them shows clean. The elements a take changed inside
   * are not outlined; the hold-Alt view does that. An ask with no selection
   * frames the smallest element that holds everything its takes change, in
   * every version, so the frame does not move from one version to the next. While a run works, the border moves. The main element carries
   * the ask's label. A click on the label or on the frame's edge opens the
   * ask's chat, where the take's controls are.
   */
  private drawFrames(s: LayerState) {
    // One clock for every moving border, so a new draw does not restart it.
    const delay = `-${Math.round(performance.now() % MOTION.ants)}ms`;
    // The corners of a frame whose run works move with the logo, unless Frame animation is Off.
    const moves = s.framePrefs.motion === "icon" && s.framePrefs.outline === "corners";
    const kept = new Set<HTMLElement>();
    for (const f of s.frames) {
      const selected = findMarked({ stamps: f.selected }, this.host);
      let els = selected;
      let again: Partial<Marks> | null = null;
      if (els.length === 0) {
        const m = askMarks(f, s.frameMarks);
        for (const r of f.runs) {
          const live = s.liveMarks.get(r);
          if (live) addMarks(m.all, live);
        }
        const frame = changeFrame(findMarked(m.all, this.host));
        els = frame ? [frame] : [];
        // No element is on the page now: the layer looks for one on each place, and draws again when one is back.
        if (els.length === 0) again = { stamps: [...f.selected, ...m.all.stamps], selectors: m.all.selectors };
      }
      const main = els[0] ?? null;
      if (main && !this.born.has(main)) this.born.set(main, location.href);
      if (!main) {
        // React may be putting a new element in place of the frame's one: the outlines stay, hidden, until it is back.
        // The label stays too; positionFrames says where it shows.
        for (const [key, d] of this.pool) {
          if (!key.startsWith(`frame:${f.ask}:`)) continue;
          this.pool.delete(key);
          d.box.hidden = true;
          this.held.set(key, d);
        }
      }
      let seen = this.seen.get(f.ask);
      if (!seen) {
        seen = new WeakSet();
        this.seen.set(f.ask, seen);
      }
      const kind = f.running ? "working" : f.queued && f.takes.length === 0 ? "queued" : "done";
      els.forEach((el, i) => {
        // By place in the frame, not by element: an element that React puts in place of another keeps its outline.
        const key = `frame:${f.ask}:${i}`;
        const old = this.pool.get(key);
        this.pool.delete(key);
        let box: HTMLElement;
        if (old) {
          box = old.box;
          // A new state drops the fade-in, so a frame that stops working does not fade in again.
          if (!box.classList.contains(kind)) box.className = `box frame ${kind}`;
        } else {
          box = h(
            "div",
            { class: `box frame ${kind}${seen.has(el) ? "" : " fresh"}`, "data-frame": f.ask },
            // The frame's edges take a click: it selects the ask, as its label does. The inside stays the app's.
            ["top", "right", "bottom", "left"].map((side) =>
              h("span", {
                class: `fedge ${side}`,
                "aria-hidden": "true",
                on: {
                  click: (e) => {
                    e.stopPropagation();
                    this.act.selectAsk(f.ask);
                  },
                },
              }),
            ),
            // The corner brackets: one dash of one path each, as in the logo. position() sets their path and dashes.
            svg(CORNERS_SVG),
          );
          this.root.append(box);
        }
        if (f.running && !box.style.animationDelay) box.style.animationDelay = delay;
        if (moves && kind === "working") this.following.add(box);
        else if (!moves || onCorners(this.places)) this.following.delete(box);
        kept.add(box);
        seen.add(el);
        // The label (labelSpot) sits on this outline: the same pad.
        this.drawn.push({ key, el, box, pad: FRAME_PAD });
      });
      const open = f.ask === s.selected;
      const chat = open && s.chatOpen;
      const ctl = this.keepCtl(f.ask, renderLabel(f, chat, s.news.has(f.ask), this.act));
      const count = selected.length;
      this.frames.push({ run: f.ask, els, main, ctl, open, chat, hits: [], again, selected: f.selected, count });
    }
    // A frame box that this draw did not keep goes: it no longer follows the logo.
    for (const box of this.following) if (!kept.has(box)) this.following.delete(box);
    this.dropCtls(new Set(s.frames.map((f) => f.ask)));
  }

  /**
   * Takes the logo's bracket places on each step of its motion, and moves
   * the corners of the frames that follow it. A frame whose run ended stops
   * following once the brackets reach the corners.
   */
  setPlaces(places: readonly number[] | null) {
    this.places = places;
    const rest = onCorners(places);
    for (const box of this.following) {
      this.paintCorners(box);
      if (rest && !box.classList.contains("working")) this.following.delete(box);
    }
  }

  /** True while a frame's corners on the page follow the logo: its motion goes on with no logo on the page. */
  cornersMove(): boolean {
    for (const box of this.following) if (box.isConnected && !box.hidden) return true;
    return false;
  }

  /**
   * Sets the path and the dashes of a frame box's corner brackets, from its
   * size as placed last and the logo's places when it follows them.
   */
  private paintCorners(box: HTMLElement) {
    if (this.prefs.outline !== "corners") return;
    const size = this.frameSize.get(box);
    const el = box.querySelector(":scope > .fcorners");
    if (!size || !el) return;
    const c = cornerDashes(size.w, size.h, this.following.has(box) ? this.places : null);
    el.toggleAttribute("hidden", !c);
    if (!c) return;
    if (size.d !== c.d) {
      size.d = c.d;
      for (const p of el.children) p.setAttribute("d", c.d);
    }
    [...el.children].forEach((p, i) => {
      const dash = c.dashes[i]!;
      p.setAttribute("stroke-dasharray", dash.array);
      p.setAttribute("stroke-dashoffset", String(dash.offset));
    });
  }

  /**
   * Puts an ask's new label on the page. The label that the ask had stays
   * and takes the new one's attributes and children, with their
   * listeners; so nothing fades in again. A spinner keeps one clock, so it
   * never jumps.
   */
  private keepCtl(run: RunId, next: HTMLElement): HTMLElement {
    const period = reducedMotion() ? 2000 : 700;
    for (const spin of next.querySelectorAll<HTMLElement>(".spin")) {
      spin.style.animationDelay = `-${Math.round(performance.now() % period)}ms`;
    }
    const kept = this.ctls.get(run);
    if (!kept || kept.tagName !== next.tagName || kept.className !== next.className) {
      kept?.remove();
      this.root.append(next);
      this.ctls.set(run, next);
      return next;
    }
    for (const a of [...kept.attributes]) if (!next.hasAttribute(a.name)) kept.removeAttribute(a.name);
    for (const a of [...next.attributes]) if (kept.getAttribute(a.name) !== a.value) kept.setAttribute(a.name, a.value);
    kept.replaceChildren(...next.childNodes);
    kept.hidden = false;
    if (!kept.isConnected) this.root.append(kept);
    return kept;
  }

  /** Removes the labels of the asks that no longer show a frame. */
  private dropCtls(live: ReadonlySet<RunId>) {
    for (const [run, el] of this.ctls) {
      if (live.has(run)) continue;
      el.remove();
      this.ctls.delete(run);
      this.lastAt.delete(run);
      this.ground.delete(run);
    }
  }

  /** The elements of an ask's frame on the page now. */
  frameEls(ask: RunId): Element[] {
    return this.frames.find((f) => f.run === ask)?.els.filter((el) => el.isConnected) ?? [];
  }

  /** The ask whose frame holds an element: the newest such ask, or "". */
  frameOf(el: Element): RunId | "" {
    for (const f of [...this.frames].reverse()) {
      if (f.els.some((x) => x === el || x.contains(el))) return f.run;
    }
    return "";
  }

  /**
   * Puts a lasting drawing on the page. When the last draw drew one with
   * the same key, that one stays and takes the new one's content (dom.ts,
   * patch). Returns the drawing on the page.
   */
  private keep(key: string, d: Drawn): HTMLElement {
    const old = this.pool.get(key);
    this.pool.delete(key);
    const box = patch(old?.box ?? null, d.box);
    if (!box.isConnected) this.root.append(box);
    this.drawn.push({ ...d, key, box });
    return box;
  }

  private drawCommentPins(s: LayerState, lastCard: HTMLElement | null) {
    const perEl = new Map<Element, number>();
    s.comments.forEach((c, i) => {
      if (c.resolved) return;
      const el = findMarked({ stamps: [c.stamp.src] }, this.host, 1)[0];
      if (!el) return;
      const stack = perEl.get(el) ?? 0;
      perEl.set(el, stack + 1);
      const no = i + 1;
      const pin = h(
        "button",
        {
          class: `cpin${s.chosen.includes(c.id) || s.openComment === c.id ? " on" : ""}`,
          type: "button",
          "aria-label": `Comment ${no}: ${c.text}`,
          title: c.text,
          on: {
            click: (e) => {
              e.stopPropagation();
              this.act.openComment(s.openComment === c.id ? "" : c.id);
            },
          },
        },
        String(no),
      );
      this.keep(`cpin:${c.id}`, {
        el,
        box: pin,
        pad: 0,
        at: (r) => ({ left: r.right - 36 - stack * 30, top: r.top - 12 }),
      });
      if (s.openComment === c.id) this.drawCard(el, c, no, s, lastCard);
    });
  }

  private drawCard(el: Element, c: CommentView, no: number, s: LayerState, last: HTMLElement | null) {
    const chosen = s.chosen.includes(c.id);
    // Each ask numbers its takes from 1: the card names the ask when more than one ask has takes.
    const take = s.takes.find((t) => t.id === c.take);
    const listed = s.takes.filter((t) => t.state === "open" || t.state === "kept");
    const on = !c.take ? "on the original" : `on ${take ? takeRef(take, listed, s.titleOf) : takeName(c.takeNo ?? 0)}`;
    const box = h(
      "div",
      { class: "popover", role: "dialog", "aria-label": `Comment ${no}` },
      h("div", { class: "text" }, c.text),
      h("div", { class: "where" }, `${stampWhere(c.stamp)} · ${on}`),
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          { class: "btn", type: "button", on: { click: () => this.act.chooseComment(c.id) } },
          chosen ? "Leave out of the ask" : "Add to the ask",
        ),
        h("button", { class: "btn ghost", type: "button", on: { click: () => this.act.resolve(c.id) } }, "Resolve"),
      ),
    );
    // The card of the last draw stays when it shows the same comment.
    const kept = last?.getAttribute("aria-label") === box.getAttribute("aria-label") ? patch(last, box) : box;
    if (!kept.isConnected) this.root.append(kept);
    this.card = { el, box: kept };
  }

  private drawAlt(s: LayerState, labels: ReadonlyMap<string, HTMLElement>, lastMenu: HTMLElement | null) {
    const marks = s.altMarks!;
    // One group for each set of asks: the takes of one ask share one label and one versions menu,
    // even when they changed different elements.
    const runOf = (id: TakeId) => s.takes.find((t) => t.id === id)?.of ?? id;
    const merged = new Map<string, Marks & { takes: TakeId[] }>();
    for (const g of marks.groups) {
      const key = [...new Set(g.takes.map(runOf))].sort().join(" ");
      const m = merged.get(key) ?? { takes: [], stamps: [], selectors: [] };
      for (const t of g.takes) if (!m.takes.includes(t)) m.takes.push(t);
      m.stamps.push(...g.stamps);
      m.selectors.push(...g.selectors);
      merged.set(key, m);
    }
    const outlined = new Set<Element>();
    for (const g of merged.values()) {
      const found = findMarked(g, this.host);
      // Only the outermost changed elements: a change inside a marked element shows on that element.
      const els = found.filter((el) => !found.some((o) => o !== el && o.contains(el)));
      if (!els.length) continue;
      const key = [...g.takes].sort().join(" ");
      els.forEach((el, i) => {
        if (outlined.has(el)) return;
        outlined.add(el);
        // By place in the group, not by element: an element that React puts in place of another keeps its outline.
        this.keep(`alt:${key}:${i}`, { el, box: h("div", { class: "box alt" }), pad: 4 });
      });
      const stamp = g.stamps[0];
      const what = stamp ? baseName(fileOf(stamp)) : (g.selectors[0] ?? "Styles");
      const label = h(
        "button",
        {
          class: "altlabel",
          type: "button",
          "aria-haspopup": "menu",
          "aria-expanded": String(s.altMenu === key),
          "aria-label": `Versions of ${what}`,
          on: {
            click: (e) => {
              e.stopPropagation();
              this.act.toggleAltMenu(key);
            },
          },
        },
        `${what} · ${g.takes.length + 1} versions ▾`,
      );
      // The group's label of the last draw stays, with the new content.
      const kept = patch(labels.get(key) ?? null, label);
      if (!kept.isConnected) this.root.append(kept);
      this.altGroups.push({ key, takes: g.takes, els, label: kept });
    }
    const open = this.altGroups.find((g) => g.key === s.altMenu);
    if (open) {
      const menu = patch(lastMenu, this.versionMenu(open.takes, s));
      if (!menu.isConnected) this.root.append(menu);
      this.menu = menu;
    }
  }

  /**
   * The versions of what a group of takes changed: Original and each take.
   * The page shows the newest run's shown take of the group, so that one
   * is checked. Original hides every shown take of the group in one press
   *: each ask with a take in the group shows the original.
   */
  private versionMenu(takes: TakeId[], s: LayerState): HTMLElement {
    const views = takes
      .map((id) => s.takes.find((t) => t.id === id))
      .filter((t): t is TakeView => Boolean(t))
      .sort((a, b) => a.no - b.no);
    const current = s.showing.findLast((id) => takes.includes(id)) ?? "";
    const item = (id: TakeId | "", label: string) =>
      h(
        "button",
        {
          type: "button",
          role: "menuitemradio",
          "aria-checked": String(id === current),
          // By take, and Original by its group: the menu of another group never keeps this item.
          "data-key": id ? `v-${id}` : `v-orig-${takes.join(",")}`,
          on: {
            click: (e) => {
              e.stopPropagation();
              if (id !== "") this.act.show(id);
              else if (current) this.act.hideTakes(takes);
            },
          },
        },
        h("span", null, label),
        h("span", { class: "on" }, id === current ? "Shown" : ""),
      );
    return h(
      "div",
      { class: "menu", role: "menu", "aria-label": "Versions" },
      item("", "Original"),
      views.map((t) => item(t.id, [takeRef(t, views, s.titleOf), t.label].filter(Boolean).join(" · "))),
      s.alt === "held" ? h("div", { class: "hint" }, `Release ${this.act.altKeyName()} to close`) : null,
    );
  }

  /**
   * Moves every drawing onto its element. The drawings are in page space
   * (space.ts), in viewport pixels, so the window scroll moves them with the
   * page before this runs again. An element's box is the part of it that its
   * scroll areas show (B6). A drawing of an element that stays put while the
   * window scrolls is fixed, and so is a part that the viewport's edge holds
   *. A page space where nothing shows takes no size.
   */
  position() {
    // An element that a frame outlines left the page, or a gone one is back: draw again now, in this frame.
    if (!this.redrawing && this.framesStale()) {
      this.redrawing = true;
      try {
        this.draw();
      } finally {
        this.redrawing = false;
      }
      return;
    }
    this.watchSizes();
    // The page spaces must not hold the document's size: read it without them.
    shrink(this.spaces);
    const frame = pageFrame(this.host);
    const read = pageRead();
    const seats = new Map<Element, Seat>();
    const seatOf = (el: Element): Seat => {
      let s = seats.get(el);
      if (!s) {
        s = el.isConnected ? seat(el, read) : { clip: null, fixed: false };
        seats.set(el, s);
      }
      return s;
    };
    const rects = new Map<Element, DOMRect>();
    // The part of the element that its scroll areas show. Hidden by them, it has no size.
    const rect = (el: Element) => {
      let r = rects.get(el);
      if (!r) {
        r = el.isConnected ? el.getBoundingClientRect() : new DOMRect();
        const clip = seatOf(el).clip;
        if (clip) {
          const v = within(r, clip);
          r = v ? new DOMRect(v.left, v.top, v.width, v.height) : new DOMRect(r.left, r.top, 0, 0);
        }
        rects.set(el, r);
      }
      return r;
    };
    /**
     * True when an element stays put while the window scrolls and its drawings are fixed. An element
     * in a sticky container is not: its drawings go in the container's lane, which sticks with it.
     */
    const stays = (el: Element) => {
      const s = seatOf(el);
      return s.fixed && !s.sticky;
    };
    /** An element's box if the page were `dy` pixels lower. An element that stays put does not move. */
    const rectAt = (el: Element, dy: number) => {
      const r = rect(el);
      return dy === 0 || stays(el) ? r : new DOMRect(r.left, r.top + dy, r.width, r.height);
    };
    /** The parts that the viewport's edge holds: they are fixed while it does. */
    const hold = new Set<HTMLElement>();
    // Every box is read before the first write: a read after a write would lay the page out again, once per outline.
    for (const d of [...this.drawn, ...this.temp]) rect(d.el);
    for (const d of [...this.drawn, ...this.temp]) {
      const r = rect(d.el);
      const visible = d.el.isConnected && (near(r) || (d.at !== undefined && r.width + r.height > 0));
      d.box.hidden = !visible;
      if (!visible) continue;
      if (d.at) {
        const p = d.at(r, d.box);
        if (!p) {
          d.box.hidden = true;
          continue;
        }
        d.box.style.left = `${Math.max(2, Math.min(p.left, innerWidth - 28))}px`;
        d.box.style.top = `${Math.max(2, p.top)}px`;
        // A comment pin held at the top edge.
        if (p.top <= 2) hold.add(d.box);
      } else {
        // The outline around the element, cut where its scroll areas end.
        const clip = seatOf(d.el).clip;
        const out = {
          left: r.left - d.pad,
          top: r.top - d.pad,
          width: r.width + d.pad * 2,
          height: r.height + d.pad * 2,
        };
        const b = (clip && within(out, clip)) || out;
        const box = new DOMRect(b.left, b.top, b.width, b.height);
        place(d.box, box);
        fitTag(d, box, 0, !stays(d.el));
        if (d.key?.startsWith("frame:")) {
          // The corners sit on the box's real corners: they follow its size.
          const was = this.frameSize.get(d.box);
          this.frameSize.set(d.box, { w: box.width, h: box.height, d: was?.d ?? "" });
          this.paintCorners(d.box);
        }
      }
    }
    this.positionAlt(rect, rectAt, hold);
    this.positionFrames(rect, rectAt, hold);
    if (this.card) {
      const r = rect(this.card.el);
      let left = Math.max(8, Math.min(r.right - 260, innerWidth - 268));
      // Keep the card clear of the panel, which is drawn above the page layer.
      const panel = this.read().avoid;
      if (panel && left + 260 > panel.left) left = Math.max(8, panel.left - 268);
      const below = r.top + 18;
      const h0 = this.card.box.offsetHeight || 120;
      const top = (dy: number) => Math.max(8, Math.min(below + dy, innerHeight - h0 - 8));
      this.card.box.style.left = `${left}px`;
      this.card.box.style.top = `${top(0)}px`;
      if (held(top(0), top)) hold.add(this.card.box);
    }
    this.stayPut(
      (el) => (el ? stays(el) : false),
      hold,
      (el) => (el?.isConnected ? seatOf(el).sticky : undefined),
    );
    // The quick chat places itself here: each space then knows whether anything in it shows. It comes after the
    // labels, and keeps off their boxes from this pass (quickRoom).
    this.act.positioned?.();
    for (const s of this.spaces) {
      const el = s.anchor?.();
      fit(s, frame, el ? seatOf(el).fixed : false);
    }
    // The lanes take viewport pixels in the layer's origin box, which is on the viewport now.
    for (const [el, lane] of this.lanes) fitLane(lane, el);
  }

  /**
   * Fixes each drawing of an element that stays put while the window
   * scrolls, as in a fixed container (space.ts), and each part in `hold`,
   * which the viewport's edge holds. The drawings of an element in
   * a sticky container go in that container's lane. The other
   * drawings scroll with the page. All keep the same viewport pixels, so a
   * switch between them does not move a drawing.
   */
  private stayPut(
    fixedAt: (el: Element | undefined) => boolean,
    hold: ReadonlySet<HTMLElement>,
    stickyOf: (el: Element | undefined) => Element | undefined,
  ) {
    const used = new Set<Element>();
    const active = this.root.isConnected ? (this.root.getRootNode() as ShadowRoot | Document).activeElement : null;
    const stay = (node: HTMLElement, el: Element | undefined) => {
      node.style.position = fixedAt(el) || hold.has(node) ? "fixed" : "";
      const sticky = stickyOf(el);
      let into = this.root;
      if (sticky) {
        used.add(sticky);
        let lane = this.lanes.get(sticky);
        if (!lane) {
          lane = makeLane();
          this.lanes.set(sticky, lane);
          this.root.append(lane.box);
        }
        into = lane.origin;
      }
      if (node.parentNode === into || !node.isConnected) return;
      // A move drops the focus: it goes back to the control that had it.
      const focused = active instanceof HTMLElement && node.contains(active) ? active : null;
      into.append(node);
      focused?.focus({ preventScroll: true });
    };
    for (const d of [...this.drawn, ...this.temp]) stay(d.box, d.el);
    for (const f of this.frames) stay(f.ctl, f.main ?? undefined);
    for (const g of this.altGroups) stay(g.label, g.els[0]);
    if (this.menu) stay(this.menu, this.menuTargets()[0]);
    if (this.card) stay(this.card.box, this.card.el);
    for (const [sticky, lane] of this.lanes) {
      if (used.has(sticky)) continue;
      // A lane with no element of its container drawn goes; anything still in it goes back to the layer.
      this.root.append(...lane.origin.children);
      lane.box.remove();
      this.lanes.delete(sticky);
    }
  }

  /**
   * Puts each group's label beside the group's first element on screen
   * (frames.ts, labelSpots): outside the outline, and never on another
   * label. The version menu opens under its label.
   */
  private positionAlt(
    rect: (el: Element) => DOMRect,
    rectAt: (el: Element, dy: number) => DOMRect,
    hold: Set<HTMLElement>,
  ) {
    let menuAt: { left: number; top: number; held: boolean } | null = null;
    const open = this.read().altMenu;
    const pad = 4;
    const outline = (r: DOMRect): Box => ({
      left: r.left - pad,
      top: r.top - pad,
      width: r.width + pad * 2,
      height: r.height + pad * 2,
    });
    /** Each shown group's first element on screen, its elements on screen, and its label's size. */
    const groups: Array<{ first: Element; els: Element[]; size: { w: number; h: number } }> = [];
    const shown: typeof this.altGroups = [];
    for (const g of this.altGroups) {
      // The group's first element on screen: top first, then left.
      let first: { el: Element; r: DOMRect } | null = null;
      const els: Element[] = [];
      for (const el of g.els) {
        const r = rect(el);
        if (!shows(r)) continue;
        els.push(el);
        if (!first || r.top < first.r.top - 1 || (Math.abs(r.top - first.r.top) <= 1 && r.left < first.r.left))
          first = { el, r };
      }
      g.label.hidden = !first;
      if (!first) continue;
      groups.push({ first: first.el, els, size: { w: g.label.offsetWidth || 160, h: g.label.offsetHeight || 24 } });
      shown.push(g);
    }
    const v = {
      w: document.documentElement.clientWidth || innerWidth,
      h: document.documentElement.clientHeight || innerHeight,
    };
    /** The labels' spots if the page were `dy` pixels lower. */
    const spotsAt = (dy: number) =>
      labelSpots(
        groups.map(
          (g): LabelAsk => ({
            anchor: outline(rectAt(g.first, dy)),
            own: g.els.map((el) => outline(rectAt(el, dy))),
            size: g.size,
          }),
        ),
        v,
      );
    const spots = spotsAt(0);
    const moved = new Map<number, Box[]>();
    const at = (dy: number) => {
      let s = moved.get(dy);
      if (!s) {
        s = spotsAt(dy);
        moved.set(dy, s);
      }
      return s;
    };
    for (const [i, g] of shown.entries()) {
      const spot = spots[i]!;
      g.label.style.left = `${spot.left}px`;
      g.label.style.top = `${spot.top}px`;
      const still = held(spot.top, (dy) => at(dy)[i]!.top);
      if (still) hold.add(g.label);
      if (g.key === open) menuAt = { left: spot.left + spot.width - 220, top: spot.top + spot.height + 4, held: still };
    }
    if (this.menu) {
      this.menu.hidden = !menuAt;
      if (menuAt) {
        const h0 = this.menu.offsetHeight || 140;
        const base = menuAt;
        const top = (dy: number) => Math.max(2, Math.min(base.top + dy, innerHeight - h0 - 4));
        this.menu.style.left = `${Math.max(2, Math.min(menuAt.left, innerWidth - 224))}px`;
        this.menu.style.top = `${top(0)}px`;
        // The menu opens under its label: it is held with its label, or at an edge of its own.
        if (menuAt.held || held(top(0), top)) hold.add(this.menu);
      }
    }
  }

  /**
   * Puts each frame's bar or tag beside its main element (frames.ts,
   * placeBar), or beside the first element that shows when the main one
   * does not. The open bar goes first, then the tags of runs that work,
   * the folded bars and the queued asks; the newest first in each. So a
   * tag that appears never moves an open bar. Each one keeps off
   * the elements of the other asks and the ones placed before it when it
   * has room, and keeps the side it opened on, above or below, while that
   * side fits. When React has put new elements in place of a frame's
   * elements, position() finds them again by stamp first, in the same
   * frame. A frame whose elements are gone keeps its open bar at
   * its last place (placeGone). A bar that the viewport's edge holds goes
   * in `hold`.
   */
  private positionFrames(
    rect: (el: Element) => DOMRect,
    rectAt: (el: Element, dy: number) => DOMRect,
    hold: Set<HTMLElement>,
  ) {
    const v = {
      w: document.documentElement.clientWidth || innerWidth,
      h: document.documentElement.clientHeight || innerHeight,
    };
    const placed: Box[] = [];
    /** The placed bars that stay put while the window scrolls. */
    const still = new Set<Box>();
    /** The placed bars if the page were `dy` pixels lower. */
    const placedAt = (dy: number) => placed.map((b) => (still.has(b) ? b : lower(b, dy)));
    /** The bar or tag of each run, as placed. */
    const bars = new Map<RunId, Box>();
    // The outline's box, as drawFrames draws it: the label meets its line exactly.
    const pad = FRAME_PAD;
    const outline = (r: DOMRect): Box => ({
      left: r.left - pad,
      top: r.top - pad,
      width: r.width + pad * 2,
      height: r.height + pad * 2,
    });
    // The selected ask's label goes first, then the newest first: a label that appears never moves the selected one.
    const rank = (f: DrawnFrame) => (f.open ? 0 : 1);
    for (const f of [...this.frames].reverse().sort((a, b) => rank(a) - rank(b))) {
      // What the pointer hovers to show the label: the outline of each element of the frame, edges included.
      f.hits = f.els.filter((x) => x.isConnected).map((x) => outline(rect(x)));
      if (!f.main) {
        this.placeGone(f, placed, bars);
        // It keeps its place in the viewport: the scroll must not move it.
        if (!f.ctl.hidden) {
          hold.add(f.ctl);
          const at = bars.get(f.run);
          if (at) still.add(at);
        }
        continue;
      }
      // Off screen, the label stays by the main element while most of it is on screen.
      const on = [f.main, ...f.els].find((x) => x.isConnected && shows(rect(x)));
      const el = on ?? (f.main.isConnected && hasBox(rect(f.main)) ? f.main : undefined);
      f.ctl.hidden = !el;
      if (!el) continue;
      const size = { w: f.ctl.offsetWidth || 80, h: f.ctl.offsetHeight || 20 };
      /** The label's spot if the page were `dy` pixels lower. */
      const spot = (dy: number) => {
        const { side: _, ...at } = labelSpot(outline(rectAt(el, dy)), size, v);
        return clearOf({ ...at, width: size.w, height: size.h }, placedAt(dy), v);
      };
      const box = spot(0);
      // The tab's corners follow its side: rounded on top above the line, at the bottom right inside it.
      f.ctl.dataset.side = labelSpot(outline(rect(el)), size, v).side;
      // Before the label is in `placed`: it must not keep off itself.
      const fixed = held(box.top, (dy) => spot(dy).top);
      placed.push(box);
      bars.set(f.run, box);
      if (fixed) {
        hold.add(f.ctl);
        still.add(box);
      }
      f.ctl.style.left = `${box.left}px`;
      f.ctl.style.top = `${box.top}px`;
      f.hits.push(box);
      // A label whose elements scrolled off screen shows while most of it is on screen.
      if (!on) f.ctl.hidden = !mostlyOnScreen(box, v);
      const url = this.born.get(f.main) ?? location.href;
      if (!f.ctl.hidden) {
        this.lastAt.set(f.run, { left: box.left, top: box.top, url });
        this.setGround(f.run, f.main);
      }
    }
    // With Frame labels Off, no label shows: the frame's edges still open the ask.
    if (this.prefs.labels === "off") for (const f of this.frames) f.ctl.hidden = true;
    this.showLabels();
    // The quick chat keeps off the bars that show.
    const shown = new Set(this.frames.flatMap((f) => (f.ctl.hidden ? [] : [bars.get(f.run)])));
    this.barsPlaced = placed.filter((b) => shown.has(b)).map((box) => ({ box, still: still.has(box) }));
  }

  /**
   * Follows the pointer for Frame labels On hover. `at` is in viewport
   * pixels, or null while the pointer is off the page, such as on the
   * panel or outside the window.
   */
  pointerAt(at: { x: number; y: number } | null) {
    this.pointer = at;
    this.showLabels();
  }

  /**
   * Shows or hides each frame's label by Frame labels (frames.ts,
   * labelShows), from the boxes as placed last. A label that is away keeps
   * its place and takes no clicks; the CSS shows it while it has the
   * keyboard focus.
   */
  private showLabels() {
    const p = this.pointer;
    for (const f of this.frames) {
      const hover = p !== null && inBoxes(f.hits, p.x, p.y);
      const away = !labelShows(this.prefs.labels, hover, f.chat);
      if (f.ctl.hasAttribute("data-away") !== away) f.ctl.toggleAttribute("data-away", away);
    }
  }

  /**
   * The stamp of the nearest stamped element around a bar's main element
   *: the part of the page that the bar belongs to, such as a modal's
   * header or the page's head. None: the bar's element has none around it.
   */
  private setGround(run: RunId, main: Element) {
    const ground = stampedAbove(main)?.getAttribute(SRC_ATTR);
    if (ground) this.ground.set(run, ground);
    else this.ground.delete(run);
  }

  /**
   * True while the part of the page around a gone frame's main element is
   * still on the page, found by its stamp. A take that removes the
   * element leaves it; a modal that closes or a new page takes it away.
   */
  private grounded(run: RunId): boolean {
    const ground = this.ground.get(run);
    return ground === undefined || findMarked({ stamps: [ground] }, this.host, 1).length > 0;
  }

  /**
   * The bar of a frame whose elements are gone. The open bar stays
   * at its last place while the page has the same address and the part of
   * the page around its element is still there, so Keep, Skip and
   * [O] stay in reach, such as when the shown take removed the element.
   * On another page, after a modal closes, and for a tag, it hides until an
   * element is back.
   */
  private placeGone(f: DrawnFrame, placed: Box[], bars: Map<RunId, Box>) {
    const last = this.lastAt.get(f.run);
    const stay = f.open && last !== undefined && last.url === location.href && this.grounded(f.run);
    f.ctl.hidden = !stay;
    if (!last || !stay) return;
    const at = { left: last.left, top: last.top, width: f.ctl.offsetWidth || 120, height: f.ctl.offsetHeight || 32 };
    f.hits.push(at);
    placed.push(at);
    bars.set(f.run, at);
    f.ctl.style.left = `${at.left}px`;
    f.ctl.style.top = `${at.top}px`;
  }

  /**
   * True when the frames no longer match the page: an element that
   * a frame outlines left it, or an element of a frame whose elements were
   * all gone is back. Also when the number of elements with the selected
   * stamps changed: a list that a filter made shorter grows again,
   * with new elements and the old ones in place. A draw then finds the
   * elements again by stamp.
   */
  private framesStale(): boolean {
    return this.frames.some(
      (f) =>
        f.els.some((el) => !el.isConnected) ||
        (f.again !== null && findMarked(f.again, this.host, 1).length > 0) ||
        (f.selected.length > 0 && findMarked({ stamps: f.selected }, this.host).length !== f.count),
    );
  }

  /** Watches the size of each element that the layer outlines, and of the page. */
  private watchSizes() {
    for (const el of [document.documentElement, document.body]) {
      if (!el || !this.pageSize || this.pageSized.has(el)) continue;
      this.pageSize.observe(el);
      this.pageSized.add(el);
    }
    if (!this.sizes) return;
    const want = new Set<Element>();
    for (const d of this.drawn) want.add(d.el);
    for (const f of this.frames) for (const el of f.els) want.add(el);
    for (const el of this.sized) {
      if (want.has(el)) continue;
      this.sizes.unobserve(el);
      this.sized.delete(el);
    }
    for (const el of want) {
      if (this.sized.has(el)) continue;
      this.sizes.observe(el);
      this.sized.add(el);
    }
  }

  /**
   * What the quick chat keeps off, if the page were `dy` pixels lower: the
   * bars and tags that show, as placed in this frame. The bars are placed
   * before the quick chat (position()), so the quick chat never reads a
   * box from an earlier frame. A bar that stays put while the window
   * scrolls does not move.
   */
  quickRoom(): (dy: number) => QuickRoom {
    // A label is small: the quick chat keeps a few pixels more off it, so a frame of lag while the page
    // scrolls does not put the one over the other.
    const bars = this.barsPlaced.map((b) => ({ ...b, box: grow(b.box, LABEL_ROOM) }));
    return (dy) => ({ bars: bars.map((b) => (b.still || dy === 0 ? b.box : lower(b.box, dy))) });
  }
  /** Moves the drawings on the next frame. Many calls in one frame move them once. */
  schedule() {
    if (this.frameId) return;
    this.frameId = requestAnimationFrame(() => {
      this.frameId = 0;
      this.position();
    });
  }

  /**
   * Follows a CSS transition or keyframe animation of the app. Both move elements with no change to the DOM, such as a lift
   * on :hover or a drawer that slides in. While one runs that can move a
   * drawing (moves), the layer places its drawings on every frame until it
   * ends; when any one ends, once more. A motion that moves no drawing is
   * not followed, so a looping one elsewhere on the page costs nothing.
   */
  follow(e: TransitionEvent | AnimationEvent) {
    if (!this.busy()) return;
    if (e.type !== "transitionrun" && e.type !== "animationstart") return this.schedule();
    const el = e.target;
    if (!(el instanceof Element) || !this.moves(el, e)) return;
    this.followUntil = Math.max(this.followUntil, performance.now() + timeLeft(el, e.type === "animationstart"));
    if (this.followId) return;
    const tick = () => {
      this.followId = 0;
      this.position();
      if (performance.now() < this.followUntil) this.followId = requestAnimationFrame(tick);
    };
    this.followId = requestAnimationFrame(tick);
  }

  /**
   * True when the motion of an element can move a drawing: the
   * element is one that the layer draws on, or holds one, such as a drawer
   * that slides in. The elements that a gone frame or a gone selection
   * looks for count too: the drawer brings them back. Any other element
   * counts only when its motion changes the layout, such as a height that
   * grows above a drawing.
   */
  private moves(el: Element, e: TransitionEvent | AnimationEvent): boolean {
    const holds = (x: Element) => x === el || el.contains(x);
    const back = (gone: Element) => {
      const stamp = gone.getAttribute(SRC_ATTR);
      const sel = stamp ? `[${SRC_ATTR}="${CSS.escape(stamp)}"]` : "";
      return sel !== "" && (el.matches(sel) || el.querySelector(sel) !== null);
    };
    if ([...this.drawn, ...this.temp].some((d) => (d.el.isConnected ? holds(d.el) : back(d.el)))) return true;
    if (this.card && holds(this.card.el)) return true;
    for (const f of this.frames) {
      if (f.els.some(holds)) return true;
      if (f.again !== null && findMarked(f.again, this.host).some(holds)) return true;
    }
    return shiftsLayout(el, e);
  }

  /**
   * The page or a scroll area in it scrolled: the drawings move on the next
   * frame. Until the scroll rests, the hover box jumps to its next element
   * and does not glide (B8, styles.ts).
   */
  scrolled() {
    this.root.classList.add("scrolling");
    clearTimeout(this.scrollTimer);
    this.scrollTimer = window.setTimeout(() => this.root.classList.remove("scrolling"), SCROLL_REST);
    this.schedule();
  }

  /** The elements of the group whose version menu is open, or none. */
  menuTargets(): Element[] {
    const open = this.read().altMenu;
    return open ? (this.altGroups.find((g) => g.key === open)?.els ?? []) : [];
  }

  /** True when something is drawn that must follow the page. */
  busy(): boolean {
    return this.drawn.length > 0 || this.temp.length > 0 || this.frames.length > 0;
  }

  /**
   * Flashes the elements of a write once, in the mark colour: an outline
   * and tint that fade in 720 ms, with an "updated" tag on the first. With
   * reduced motion, a still outline for 0.9 s.
   */
  flash(marks: Marks, ask: RunId | "" = ""): number {
    const still = reducedMotion();
    const found = findMarked(marks, this.host).filter((el) => shows(el.getBoundingClientRect()) || !hasLayout());
    // A write inside its own ask's frame does not outline the elements it
    // changed: the frame pulses once, so the change inside it shows clean. A
    // frame holds all of its ask's changes, so it can be large: a write of
    // another ask inside it still gets its own outline.
    const framed = this.frames.filter((f) => f.run === ask).flatMap((f) => f.els);
    const pulse = new Set<Element>();
    const els = found.filter((el) => {
      const around = framed.find((fr) => fr === el || fr.contains(el) || el.contains(fr));
      if (around) pulse.add(around);
      return !around;
    });
    for (const fr of pulse) {
      this.addTemp(
        { el: fr, box: h("div", { class: "box framepulse", "data-pulse": "" }), pad: 4 },
        still ? MOTION.stillFlash : MOTION.flash,
      );
    }
    els.forEach((el, i) => {
      const box = h(
        "div",
        { class: "box flash", "data-flash": "" },
        i === 0 ? h("span", { class: "updated" }, "updated") : null,
      );
      this.addTemp({ el, box, pad: 6 }, still ? MOTION.stillFlash : MOTION.flash);
    });
    this.position();
    return els.length + pulse.size;
  }

  /** Hides the seam of a take switch: a short unblur over the switched elements. Nothing with reduced motion. */
  swap(els: Element[]) {
    if (reducedMotion()) return;
    for (const el of els.slice(0, MAX_PER_MARK)) {
      this.addTemp({ el, box: h("div", { class: "box swap" }), pad: 4 }, MOTION.swap);
    }
    this.position();
  }

  private addTemp(d: Drawn, ms: number) {
    // React may put a new element in place of this one while the flash or the unblur plays,
    // as a take switch does: the drawing goes on there, found by its stamp and place.
    const stamp = d.el.getAttribute(SRC_ATTR);
    const nth = stamp ? sameStamp(stamp).indexOf(d.el) : -1;
    let live = true;
    const follow = () => {
      if (!live || !stamp) return;
      const again = d.el.isConnected ? null : sameStamp(stamp)[nth];
      if (again) {
        d.el = again;
        this.position();
      }
      requestAnimationFrame(follow);
    };
    if (nth >= 0) requestAnimationFrame(follow);
    this.root.append(d.box);
    this.temp.push(d);
    setTimeout(() => {
      live = false;
      d.box.remove();
      this.temp = this.temp.filter((x) => x !== d);
    }, ms + 40);
  }
}

/** The page's elements with a stamp, in page order. */
function sameStamp(stamp: string): Element[] {
  return [...document.querySelectorAll(`[${SRC_ATTR}="${CSS.escape(stamp)}"]`)];
}

/**
 * How long the CSS transitions, or the CSS keyframe animations, of an
 * element still run, in milliseconds, with their delay. The layer
 * follows each one to its end. An endless animation counts one round: the
 * layer does not place on every frame for good.
 */
function timeLeft(el: Element, animation: boolean): number {
  if (typeof el.getAnimations !== "function") return 0;
  const kind = animation ? globalThis.CSSAnimation : globalThis.CSSTransition;
  if (typeof kind !== "function") return 0;
  let most = 0;
  for (const a of el.getAnimations()) {
    if (!(a instanceof kind)) continue;
    const t = a.effect?.getComputedTiming();
    if (!t) continue;
    const end = Number(t.endTime);
    const stop = Number.isFinite(end) ? end : Number(t.delay ?? 0) + Number(t.duration ?? 0);
    const left = stop - Number(a.currentTime ?? 0);
    if (Number.isFinite(left)) most = Math.max(most, left);
  }
  return most;
}

/**
 * CSS properties whose motion moves no other element: it changes only how
 * an element looks, not where the elements around it sit.
 */
const PAINT_ONLY = new Set([
  "transform",
  "translate",
  "rotate",
  "scale",
  "opacity",
  "visibility",
  "color",
  "background",
  "background-color",
  "background-position",
  "border-color",
  "outline",
  "outline-color",
  "box-shadow",
  "text-shadow",
  "filter",
  "backdrop-filter",
  "clip-path",
  "fill",
  "stroke",
]);

/** The keys of a keyframe that name no CSS property. */
const NOT_PROPS = new Set(["offset", "computedOffset", "easing", "composite"]);

/**
 * True when a CSS transition or keyframe animation can move other
 * elements: it changes a property other than the PAINT_ONLY ones,
 * such as a height or a margin.
 */
function shiftsLayout(el: Element, e: TransitionEvent | AnimationEvent): boolean {
  if ("propertyName" in e) return !PAINT_ONLY.has(e.propertyName);
  if (typeof el.getAnimations !== "function" || typeof globalThis.CSSAnimation !== "function") return false;
  for (const a of el.getAnimations()) {
    if (!(a instanceof CSSAnimation) || a.animationName !== e.animationName) continue;
    const effect = a.effect;
    if (!effect || !("getKeyframes" in effect)) continue;
    for (const frame of (effect as KeyframeEffect).getKeyframes())
      for (const key of Object.keys(frame)) {
        if (NOT_PROPS.has(key)) continue;
        if (!PAINT_ONLY.has(key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`))) return true;
      }
  }
  return false;
}

/** False in a DOM with no layout (tests): every box is zero there. */
export function hasLayout(): boolean {
  const r = document.documentElement.getBoundingClientRect();
  return r.width > 0 || r.height > 0;
}

/**
 * The label of an ask's frame, at its top-left corner: the ask's title in
 * a tab of the mark colour on the outline (frames.ts, labelSpot). While a
 * run of the ask works, a white tab with a spinner; while its run waits in
 * the queue, a white tab with a dashed border. After the title, the take that the ask shows, such as
 * "1 · v2" (frames.ts, shownTag). A white dot says that the ask has news
 * that the person has not seen. A click selects the ask and opens its chat.
 */
export function renderLabel(
  f: FrameAsk,
  open: boolean,
  news: boolean,
  act: Pick<LayerActions, "selectAsk">,
): HTMLElement {
  const state = f.running ? "working" : f.queued && f.takes.length === 0 ? "queued" : "ready";
  const how = state === "working" ? `, working: ${f.step}` : state === "queued" ? ", waits its turn" : "";
  const tag = shownTag(f);
  return h(
    "button",
    {
      class: "flabel",
      type: "button",
      "aria-label": `${f.title}${tag ? `, shows ${tag.spoken}` : ""}${how}${news ? ", has news" : ""}. Open its chat.`,
      "aria-expanded": String(open),
      title: `${f.title}${tag ? ` ${tag.text}` : ""}${how}`,
      "data-state": state,
      "data-flabel": f.ask,
      "data-fkey": `label:${f.ask}`,
      ...(news ? { "data-news": "" } : {}),
      on: {
        click: (e) => {
          e.stopPropagation();
          act.selectAsk(f.ask);
        },
      },
    },
    state === "working" ? h("span", { class: "spin", "aria-hidden": "true" }) : null,
    h("span", { class: "fltext" }, f.title),
    // The space is for the text only: the label's gap sets the room in the layout.
    tag ? [" ", h("span", { class: "fltake", "data-flabel-take": "" }, tag.text)] : null,
    news ? h("span", { class: "fnews", "aria-hidden": "true" }) : null,
  );
}

/** A frame's corner brackets: four paths that the layer gives a path and a dash each (corners.ts). */
const CORNERS_SVG = '<svg class="fcorners" aria-hidden="true"><path/><path/><path/><path/></svg>';

/** The room that the quick chat keeps around a frame's label, in pixels. */
const LABEL_ROOM = 6;

/** A box grown by `by` pixels on each side. */
const grow = (b: Box, by: number): Box => ({
  left: b.left - by,
  top: b.top - by,
  width: b.width + by * 2,
  height: b.height + by * 2,
});
